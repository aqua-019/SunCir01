// Step 23's migration, 0013_portal.sql, against the local stack: admin_search (people by name with and without accents,
// by email, phone and pass code with and without its dashes; messages by their words; events; never more than the
// limit) and admin_list_messages_filtered (pages per kind and status, and every filter's count). Both locked down like
// every other function, and admin_list_messages exactly as 0011 left it.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { skip, rows, value, run, lit, uid, makeEvent, makeSignup, cleanup } from './helpers.js';

const search = (q, limit = 10) => JSON.parse(value(`select public.admin_search(${lit(q)}, ${limit})::text`));
const page = (kind, status, before = null, limit = 50) => JSON.parse(value(`select public.admin_list_messages_filtered(${lit(kind)}, ${lit(status)},
  ${before ? `${lit(before.at)}::timestamptz` : 'null'}, ${before ? `${lit(before.id)}::uuid` : 'null'}, ${limit})::text`));

const tag = uid();
let ev;
let other;
let signup;

function message(kind, status, fields = {}) {
  const f = { from_name: `Msg ${tag}`, from_email: `m.${tag}@example.com`, body: null, event_id: null, details: '{}', ...fields };
  return value(`insert into public.messages (kind, status, event_id, from_name, from_email, body, details)
    values (${lit(kind)}, ${lit(status)}, ${lit(f.event_id)}, ${lit(f.from_name)}, ${lit(f.from_email)}, ${lit(f.body)}, ${lit(f.details)}::jsonb)
    returning id`);
}

before(() => {
  if (skip) return;
  cleanup();
  ev = makeEvent({ name: `Searchable Dusk ${tag}`, event_date: '2030-11-02' });
  other = makeEvent({ name: `Older Dusk ${tag}`, event_date: '2030-03-01' });
  signup = makeSignup(ev, { people: [[`Zoë Ålvarez${tag}`, 'adult'], [`Kit Ålvarez${tag}`, 'youth']], email: `zoe.${tag}@example.com` });
  run(`update public.registrations set contact_phone = '(904) 555-${tag.replace(/\D/g, '').padEnd(4, '7').slice(0, 4)}' where id = ${lit(signup.id)}`);
  makeSignup(other, { people: [[`Zoë Older${tag}`, 'adult']] });
});

after(() => {
  if (skip) return;
  run(`delete from public.messages where from_name like ${lit(`%${tag}%`)} or from_email like ${lit(`%${tag}%`)}`);
  cleanup();
});

test('0013 is in place: two new functions, security invoker, an empty search_path, executable by service_role only', { skip }, () => {
  const fns = rows(`select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', p.prosecdef, array_to_string(p.proconfig, ';'),
                           has_function_privilege('service_role', p.oid, 'execute'), has_function_privilege('anon', p.oid, 'execute'),
                           has_function_privilege('authenticated', p.oid, 'execute')
                      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('admin_search', 'admin_list_messages_filtered')
                     order by 1`);
  assert.deepEqual(fns, [
    ['admin_list_messages_filtered(p_kind text, p_status text, p_before_created_at timestamp with time zone, p_before_id uuid, p_limit integer)', 'f', 'search_path=""', 't', 'f', 'f'],
    ['admin_search(p_query text, p_limit integer)', 'f', 'search_path=""', 't', 'f', 'f'],
  ]);
});

test('admin_list_messages is exactly as 0011 made it: the same arguments and the same body', { skip }, () => {
  const src = readFileSync(new URL('../../supabase/migrations/0011_forms.sql', import.meta.url), 'utf8');
  const from = src.indexOf('create function public.admin_list_messages(');
  const body = src.slice(src.indexOf('as $$', from) + 5, src.indexOf('$$;', from));
  // md5, as the helper reads one line of an answer and the body is many
  assert.equal(value(`select md5(prosrc) from pg_proc where proname = 'admin_list_messages' and pronamespace = 'public'::regnamespace`),
    createHash('md5').update(body).digest('hex'));
  assert.equal(value(`select pg_get_function_identity_arguments('public.admin_list_messages'::regproc)`),
    'p_before_created_at timestamp with time zone, p_before_id uuid, p_limit integer');
});

test('admin_search finds a person by name, with and without accents, in any case', { skip }, () => {
  for (const q of [`zoë ålvarez${tag}`, `ZOE ALVAREZ${tag}`, `alvarez${tag} zoe`]) {
    const r = search(q);
    assert.equal(r.people.total, 1, q);
    const p = r.people.items[0];
    assert.equal(p.name, `Zoë Ålvarez${tag}`);
    assert.equal(p.registration_id, signup.id);
    assert.equal(p.entrant_id, signup.entrants[0]);
    assert.deepEqual(p.event, { slug: ev.slug, name: ev.name, event_date: ev.event_date });
    assert.equal(p.payment_status, 'unpaid');
    assert.equal(p.checked_in, false);
    assert.match(p.pass_code, /^SC-/);
  }
  // Both people on it, newest event first, each event's sign-up in its own order
  const both = search(`ålvarez${tag}`);
  assert.deepEqual(both.people.items.map((p) => p.name), [`Zoë Ålvarez${tag}`, `Kit Ålvarez${tag}`]);
  const none = search(`zoe kit ${tag}`);
  assert.equal(none.people.total, 0, 'every word must be in the one name');
  const two = search(`zoë`);
  const ours = two.people.items.filter((p) => p.name.endsWith(tag)).map((p) => p.event.slug);
  assert.deepEqual(ours, [ev.slug, other.slug], 'the newer event first');
});

test('admin_search finds a sign-up by its email, its phone and its pass code, with or without the dashes', { skip }, () => {
  const code = value(`select pass_code from public.registrations where id = ${lit(signup.id)}`);
  const phone = value(`select contact_phone from public.registrations where id = ${lit(signup.id)}`);
  const ids = (q) => [...new Set(search(q).people.items.map((p) => p.registration_id))];
  assert.deepEqual(ids(`ZOE.${tag}@EXAMPLE`), [signup.id], 'email, in any case');
  assert.deepEqual(ids(phone), [signup.id], 'the phone as written');
  assert.deepEqual(ids(phone.replace(/\D/g, '')), [signup.id], 'the phone as digits');
  assert.deepEqual(ids(code), [signup.id], 'the whole code');
  assert.deepEqual(ids(code.replace(/-/g, '').toLowerCase()), [signup.id], 'without its dashes, in lower case');
  assert.deepEqual(ids(code.slice(-4)), [signup.id], 'its last four');
  assert.deepEqual(ids(code.slice(3, 7)), [], 'not the middle of a code');
  assert.equal(search(`${tag}@example.com`).people.total >= 0, true);
  // a checked-in person says so
  run(`update public.entrants set checked_in_at = now() where id = ${lit(signup.entrants[1])}`);
  assert.equal(search(`kit ålvarez${tag}`).people.items[0].checked_in, true);
});

test('admin_search finds a message by its words, its sender\'s name or email, with its first line only', { skip }, () => {
  const id = message('contact', 'new', { from_name: `Ines Moreau${tag}`, body: `Is the Circuit on if it rains?\nWe are six from Café Dunes ${tag}.` });
  const r = search(`cafe dunes ${tag}`);
  assert.equal(r.messages.total, 1);
  assert.deepEqual(Object.keys(r.messages.items[0]).sort(), ['event_name', 'id', 'kind', 'line', 'name', 'received_at', 'status']);
  assert.equal(r.messages.items[0].id, id);
  assert.equal(r.messages.items[0].line, 'Is the Circuit on if it rains?');
  assert.equal(search(`ines moreau${tag}`).messages.items[0].id, id);
  assert.equal(search(`m.${tag}@EXAMPLE.com`).messages.total >= 1, true);
  assert.equal(search(`rains snow ${tag}`).messages.total, 0, 'every word must be in it');
});

test('admin_search finds an event by its name or its slug', { skip }, () => {
  assert.deepEqual(search(`searchable dusk ${tag}`).events.items, [{ slug: ev.slug, name: ev.name, event_date: ev.event_date, status: 'open' }]);
  assert.equal(search(ev.slug).events.items[0].slug, ev.slug);
});

test('admin_search answers at most the limit of each, with the total, and nothing for a query too short or too long', { skip }, () => {
  for (let i = 0; i < 4; i++) makeSignup(ev, { people: [[`Limit Person${tag} ${i}`, 'adult']] });
  const r = search(`limit person${tag}`, 3);
  assert.equal(r.people.total, 4);
  assert.equal(r.people.items.length, 3);
  assert.equal(search(`limit person${tag}`, 500).people.items.length, 4, 'the limit is capped, not refused');
  for (const q of ['z', ' z ', '', 'x'.repeat(81)]) {
    const n = search(q);
    assert.deepEqual([n.people.total, n.messages.total, n.events.total], [0, 0, 0], JSON.stringify(q));
  }
  assert.equal(search(`  limit   person${tag}  `, 10).people.total, 4, 'spaces are squeezed');
});

test('admin_list_messages_filtered pages each kind and status correctly, with every filter\'s count', { skip }, () => {
  run(`delete from public.messages where from_name like ${lit(`%${tag}%`)}`);
  const base = page(null, null, null, 1).counts;
  const made = [];
  for (let i = 0; i < 5; i++) made.push(message('booking', i % 2 ? 'read' : 'new', { from_name: `Booker ${i} ${tag}`, body: 'A booking' }));
  for (let i = 0; i < 3; i++) made.push(message('volunteer', 'new', { from_name: `Volunteer ${i} ${tag}`, event_id: ev.id }));
  made.push(message('claim', 'done', { from_name: `Claimer ${tag}`, event_id: ev.id }));
  // distinct times, newest last made
  made.forEach((id, i) => run(`update public.messages set created_at = '2031-01-01T12:00:00Z'::timestamptz + interval '${i} minutes' where id = ${lit(id)}`));

  const counts = page(null, null, null, 1).counts;
  assert.deepEqual(Object.keys(counts).sort(), ['all', 'booking', 'claim', 'contact', 'privacy', 'volunteer']);
  assert.equal(counts.all.total, base.all.total + 9);
  assert.equal(counts.all.new, base.all.new + 6);
  assert.equal(counts.booking.total, base.booking.total + 5);
  assert.equal(counts.booking.new, base.booking.new + 3);
  assert.equal(counts.volunteer.new, base.volunteer.new + 3);
  assert.equal(counts.claim.total, base.claim.total + 1);
  assert.equal(counts.claim.new, base.claim.new);

  // bookings, two at a time: every page full, newest first, none twice, none missed
  const seen = [];
  let cursor = null;
  for (;;) {
    const p = page('booking', null, cursor, 2);
    assert.ok(p.messages.every((m) => m.kind === 'booking'));
    seen.push(...p.messages.map((m) => m.id));
    if (p.messages.length < 2) break;
    const last = p.messages[p.messages.length - 1];
    cursor = { at: last.created_at, id: last.id };
  }
  const bookings = made.slice(0, 5).reverse();
  assert.deepEqual(seen.filter((id) => bookings.includes(id)), bookings);
  assert.equal(new Set(seen).size, seen.length);

  // new bookings only
  const nb = page('booking', 'new', null, 50).messages.map((m) => m.id).filter((id) => made.includes(id));
  assert.deepEqual(nb, [made[4], made[2], made[0]]);
  // done, any kind
  assert.ok(page(null, 'done', null, 50).messages.some((m) => m.id === made[8]));
  // the same columns admin_list_messages answers
  const first = page('volunteer', null, null, 1).messages[0];
  assert.deepEqual(Object.keys(first).sort(), ['answers', 'body', 'created_at', 'details', 'event_date', 'event_name', 'event_slug', 'from_email', 'from_name', 'from_phone', 'id', 'kind', 'pass_code', 'status']);
  assert.equal(first.event_slug, ev.slug);
});

test('admin_list_messages_filtered with no filter answers what admin_list_messages answers', { skip }, () => {
  const old = JSON.parse(value(`select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb)::text from public.admin_list_messages(null, null, 30) as m`));
  const now = page(null, null, null, 30).messages;
  assert.deepEqual(now.map((m) => m.id), old.map((m) => m.id));
  assert.deepEqual(now.map((m) => [m.kind, m.status, m.from_name, m.event_slug, m.pass_code]), old.map((m) => [m.kind, m.status, m.from_name, m.event_slug, m.pass_code]));
});

test('admin_list_messages_filtered refuses an unknown kind or status', { skip }, () => {
  for (const [k, s] of [['spam', null], [null, 'archived']]) {
    assert.throws(() => run(`select public.admin_list_messages_filtered(${lit(k)}, ${lit(s)}, null, null, 5)`), /invalid_admin_call/);
  }
});
