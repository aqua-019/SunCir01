// Step 25's migration (0015_signups.sql) against the local stack: joining the waitlist and joining again, offering a
// spot, a sign-up from the same address marking the entry signed up, removal with Undo and for good, every entry
// removed with its event (and its emails' addresses and words blanked), the team's note with who and when, audit rows
// with ids and counts only, and everything locked down. Calls go through lib/db.js with the secret key, as
// /api/message and /api/admin do.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { skip, rows, value, run, lit, uid, actors, makeEvent, makeSignup, cleanup, refusal, anonClient } from './helpers.js';
import { waiverSha } from '../../lib/forms.js';

const { db } = skip ? {} : await import('../../lib/db.js');
const { supabaseStore } = skip ? {} : await import('../../lib/admin/store.js');

after(() => cleanup());

const NEW_FUNCTIONS = ['waitlist_forget', 'waitlist_signed_up', 'waitlist_purge', 'waitlist_entry_json', 'waitlist_counts', 'waitlist_join',
  'waitlist_email_record', 'admin_waitlist', 'admin_waitlist_summary', 'admin_waitlist_offer', 'admin_waitlist_remove',
  'admin_waitlist_restore', 'admin_waitlist_export', 'admin_registration_note', 'admin_registration_json', 'admin_waitlist_today',
  'admin_search'];

async function rpc(name, args) {
  const { data, error } = await db().rpc(name, args);
  if (error) throw error;
  return data;
}

/** waitlist_join's arguments, as api/message.js sends them. */
function joinArgs(slug, over = {}) {
  return {
    p_request_id: randomUUID(), p_event_slug: slug, p_name: 'Wait Lister', p_email: `wait.${uid()}@example.com`, p_phone: null,
    p_adults: 2, p_youth: 1, p_news_opt_in: false, p_form_version: null, ...over,
  };
}

/** An open event with every spot taken: capacity 1 and one sign-up of one person. */
function fullEvent(fields = {}) {
  const e = makeEvent({ capacity: 1, ...fields });
  makeSignup(e);
  return e;
}

/** register_signup_v2's arguments for one adult, as api/register.js sends them. */
function signupArgs(slug, email) {
  const tag = uid();
  const title = `dbt-${tag} Waiver`, text = `dbt-${tag} at my own risk.`, full = `dbt-${tag} in full.`;
  return {
    p_request_id: randomUUID(), p_event_slug: slug, p_entrants: [{ full_name: 'Wait Lister', division: 'adult', answers: [] }],
    p_contact_email: email, p_contact_phone: null, p_news_opt_in: false, p_waiver_signed_name: 'Wait Lister', p_guardian_confirmed: false,
    p_photo_permission: true, p_privacy_note: null,
    p_pass_code: `SC-W${uid().slice(0, 3).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}`,
    p_total_cents: 2000, p_payment_status: 'unpaid', p_answers: [], p_form_version: null,
    p_waiver: { sha256: waiverSha(title, text, full), title, text, full },
  };
}

// ---------------------------------------------------------------- joining

test('joining: one entry; the same request or the same address (any case) answers the first entry unchanged', { skip }, async () => {
  const e = fullEvent();
  const args = joinArgs(e.slug, { p_email: `Wait.${uid()}@Example.com`, p_phone: ' +1 904 555 0100 ', p_news_opt_in: true });
  const first = await rpc('waitlist_join', args);
  assert.equal(first.replayed, false);
  assert.equal(first.event.slug, e.slug);
  assert.equal(first.phone, '+1 904 555 0100');
  assert.equal(first.email_tried, false);
  assert.deepEqual(first.notice_sent_to, []);
  const again = await rpc('waitlist_join', args);
  assert.deepEqual([again.replayed, again.id], [true, first.id], 'the same request');
  const other = await rpc('waitlist_join', { ...args, p_request_id: randomUUID(), p_email: args.p_email.toLowerCase(), p_name: 'Someone Else', p_adults: 1, p_youth: 0 });
  assert.deepEqual([other.replayed, other.id, other.name, other.adults], [true, first.id, 'Wait Lister', 2], 'the same address: the first entry, unchanged');
  assert.equal(value(`select count(*) from public.waitlist where event_id = ${lit(e.id)}`), '1');
  const c = await rpc('waitlist_counts', { p_event_id: e.id });
  assert.deepEqual([c.entries, c.waiting, c.people_waiting, c.capacity, c.going, c.spots_free], [1, 1, 3, 1, 1, 0]);
});

test('joining is refused when a spot is free, the event is not open or past, a draft, or the form is not right', { skip }, async () => {
  const roomy = makeEvent({ capacity: 40 });
  assert.equal(await refusal(rpc('waitlist_join', joinArgs(roomy.slug))), 'not_full');
  assert.equal(await refusal(rpc('waitlist_join', joinArgs(makeEvent({ capacity: null }).slug))), 'not_full', 'no limit: never full');
  assert.equal(await refusal(rpc('waitlist_join', joinArgs(fullEvent({ status: 'closed' }).slug))), 'event_not_open');
  assert.equal(await refusal(rpc('waitlist_join', joinArgs(fullEvent({ status: 'draft' }).slug))), 'event_not_found');
  assert.equal(await refusal(rpc('waitlist_join', joinArgs(`dbt-${uid()}`))), 'event_not_found');
  const full = fullEvent();
  for (const bad of [{ p_adults: 0, p_youth: 0 }, { p_adults: 5, p_youth: 4 }, { p_name: ' ' }, { p_email: 'nope' }, { p_news_opt_in: null }]) {
    assert.equal(await refusal(rpc('waitlist_join', joinArgs(full.slug, bad))), 'invalid_waitlist', JSON.stringify(bad));
  }
  const used = joinArgs(full.slug);
  await rpc('waitlist_join', used);
  assert.equal(await refusal(rpc('waitlist_join', { ...used, p_event_slug: fullEvent().slug })), 'request_conflict');
  run(`update public.events set event_date = '2020-01-01' where id = ${lit(full.id)}`);
  assert.equal(await refusal(rpc('waitlist_join', joinArgs(full.slug))), 'event_not_open', 'a past event');
});

// ---------------------------------------------------------------- offering a spot, and signing up

test('offering a spot marks each entry with when and by whom; a sign-up from the same address marks it signed up', { skip }, async () => {
  const { staff } = actors();
  const store = supabaseStore();
  const e = fullEvent();
  const a = await rpc('waitlist_join', joinArgs(e.slug, { p_email: `Offer.${uid()}@Example.com` }));
  const b = await rpc('waitlist_join', joinArgs(e.slug));
  const d = await store.waitlistOffer(staff, e.slug, [a.id, b.id]);
  assert.deepEqual(d.offered.map((o) => [o.id, o.offers]), [[a.id, 1], [b.id, 1]]);
  assert.equal(d.skipped, 0);
  let list = await store.waitlist(e.slug);
  const staffName = value(`select display_name from public.staff where id = ${lit(staff)}`);
  assert.deepEqual(list.entries.map((x) => [x.state, x.offered_by, x.offers]), [['offered', staffName, 1], ['offered', staffName, 1]], 'by whom');
  assert.ok(list.entries.every((x) => x.offered_at), 'when');
  // an offer holds no place: a spot opens, and the first to sign up has it
  run(`update public.events set capacity = 2 where id = ${lit(e.id)}`);
  await rpc('register_signup_v2', signupArgs(e.slug, a.email.toUpperCase()));
  list = await store.waitlist(e.slug);
  const signed = list.entries.find((x) => x.id === a.id);
  assert.equal(signed.state, 'signed_up');
  assert.ok(signed.signed_up_at);
  assert.match(signed.pass_code, /^SC-W/);
  assert.equal(list.entries.find((x) => x.id === b.id).state, 'offered');
  assert.deepEqual([list.counts.signed_up, list.counts.offered, list.counts.spots_free], [1, 1, 0]);
  // offering again skips the one signed up; an entry of another event is refused
  const again = await store.waitlistOffer(staff, e.slug, [a.id, b.id]);
  assert.deepEqual([again.offered.length, again.skipped, again.offered[0].offers], [1, 1, 2]);
  const elsewhere = await rpc('waitlist_join', joinArgs(fullEvent().slug));
  assert.equal(await refusal(store.waitlistOffer(staff, e.slug, [elsewhere.id])), 'waitlist_not_found');
  // the audit rows: ids and counts, no name or address
  const audit = rows(`select details::text from public.audit_log where action = 'waitlist_offered' and target_id = ${lit(e.id)} order by created_at`);
  assert.equal(audit.length, 2);
  for (const [details] of audit) {
    assert.deepEqual(Object.keys(JSON.parse(details)).sort(), ['entries', 'event_id', 'waitlist_ids']);
    assert.doesNotMatch(details, /@|Wait Lister/);
  }
});

// ---------------------------------------------------------------- remove, Undo, and for good

test('remove, Undo within 10 minutes, then gone for good; joining again after a removal is a new entry', { skip }, async () => {
  const { staff, owner } = actors();
  const store = supabaseStore();
  const e = fullEvent();
  const a = await rpc('waitlist_join', joinArgs(e.slug));
  const r = await store.waitlistRemove(staff, a.id);
  assert.equal(r.counts.entries, 0);
  assert.equal((await store.waitlist(e.slug)).entries.length, 0);
  const back = await store.waitlistRestore(staff, a.id);
  assert.equal(back.entry.id, a.id);
  assert.equal(back.counts.entries, 1);
  await store.waitlistRemove(owner, a.id);
  // the same person joins again: a new entry, the removed one gone
  const again = await rpc('waitlist_join', joinArgs(e.slug, { p_email: a.email }));
  assert.equal(again.replayed, false);
  assert.notEqual(again.id, a.id);
  assert.equal(value(`select count(*) from public.waitlist where id = ${lit(a.id)}`), '0');
  // removed over 10 minutes ago: purged, and Undo has nothing to bring back
  await store.waitlistRemove(staff, again.id);
  run(`update public.waitlist set removed_at = now() - interval '11 minutes' where id = ${lit(again.id)}`);
  await rpc('waitlist_purge', {});
  assert.equal(value(`select count(*) from public.waitlist where id = ${lit(again.id)}`), '0');
  assert.equal(await refusal(store.waitlistRestore(staff, again.id)), 'waitlist_not_found');
  const actions = rows(`select action, details::text from public.audit_log where target_id in (${lit(a.id)}, ${lit(again.id)}) order by created_at`);
  assert.deepEqual(actions.map((x) => x[0]), ['waitlist_removed', 'waitlist_restored', 'waitlist_removed', 'waitlist_removed']);
  for (const [, details] of actions) assert.deepEqual(Object.keys(JSON.parse(details)), ['event_id']);
});

test('every entry goes with its event, and its emails keep only whether each went: no address, no words', { skip }, async () => {
  const e = fullEvent();
  const a = await rpc('waitlist_join', joinArgs(e.slug));
  await rpc('waitlist_email_record', { p_waitlist_id: a.id, p_sent_by: null, p_kind: 'waitlist', p_subject: "You're on the waitlist for Database Test",
    p_body: 'Wait Lister, you are on the list.', p_email: a.email, p_status: 'skipped', p_provider_id: null, p_error_code: 'test_address',
    p_idempotency_key: `waitlist/${a.id}`, p_http_status: null });
  await rpc('waitlist_email_record', { p_waitlist_id: a.id, p_sent_by: null, p_kind: 'team_notice', p_subject: '[Sunset Circuit] Waitlist entry from Wait Lister',
    p_body: `Name: Wait Lister\nEmail: ${a.email}`, p_email: 'team@sunset-circuit.com', p_status: 'sent', p_provider_id: 're_1', p_error_code: null,
    p_idempotency_key: `wl/${a.id}/team@sunset-circuit.com`, p_http_status: 200 });
  const again = await rpc('waitlist_join', joinArgs(e.slug, { p_email: a.email }));
  assert.equal(again.email_tried, true, 'the joined email is tried once');
  assert.deepEqual(again.notice_sent_to, ['team@sunset-circuit.com']);
  const logs = rows(`select id from public.email_log where waitlist_id = ${lit(a.id)}`).map((x) => x[0]);
  assert.equal(logs.length, 2);
  // the event goes (its sign-ups first, as admin_event_delete and the tests' cleanup do)
  run(`delete from public.registrations where event_id = ${lit(e.id)}; delete from public.events where id = ${lit(e.id)};`);
  assert.equal(value(`select count(*) from public.waitlist where id = ${lit(a.id)}`), '0');
  const left = rows(`select l.kind, l.subject, l.body, x.email, x.status from public.email_log l join public.email_log_recipients x on x.log_id = l.id
                      where l.id in (${logs.map(lit).join(', ')}) order by l.kind`);
  assert.deepEqual(left, [['team_notice', '', '', 'team@sunset-circuit.com', 'sent'], ['waitlist', "You're on the waitlist for Database Test", '', '', 'skipped']],
    'the team notice keeps the team\'s address only; the person\'s email keeps no address and no words');
});

// ---------------------------------------------------------------- the export

test('the waitlist\'s export is for owners, and recorded with a count', { skip }, async () => {
  const { staff, owner } = actors();
  const store = supabaseStore();
  const e = fullEvent();
  await rpc('waitlist_join', joinArgs(e.slug));
  assert.equal(await refusal(store.waitlistExport(staff, e.slug)), 'owner_only');
  const d = await store.waitlistExport(owner, e.slug);
  assert.equal(d.entries.length, 1);
  assert.deepEqual(JSON.parse(value(`select details::text from public.audit_log where action = 'waitlist_export' and target_id = ${lit(e.id)}`)), { event_id: e.id, entries: 1 });
});

// ---------------------------------------------------------------- the team's note

test('the team\'s note: who wrote it last and when, at most 500 characters, removed when empty, and an audit row with no words', { skip }, async () => {
  const { staff, owner } = actors();
  const store = supabaseStore();
  const e = makeEvent();
  const s = makeSignup(e);
  const d = await store.registrationNote(staff, s.id, 'Needs the ramp at the north gate.');
  assert.equal(d.changed, 1);
  assert.equal(d.registration.team_note, 'Needs the ramp at the north gate.');
  assert.ok(d.registration.team_note_by);
  assert.ok(d.registration.team_note_at);
  assert.ok(d.totals);
  const same = await store.registrationNote(owner, s.id, 'Needs the ramp at the north gate.');
  assert.equal(same.changed, 0, 'the same words: nothing changes, and no audit row');
  assert.equal(await refusal(store.registrationNote(owner, s.id, 'x'.repeat(501))), 'note_too_long');
  assert.equal((await store.registrationNote(owner, s.id, '😀'.repeat(500))).changed, 1, '500 characters, not bytes');
  const gone = await store.registrationNote(owner, s.id, null);
  assert.deepEqual([gone.registration.team_note, gone.registration.team_note_by, gone.registration.team_note_at], [null, null, null]);
  // GET event's sign-ups carry the note
  await store.registrationNote(owner, s.id, 'Back again');
  const detail = await store.eventDetail(e.slug);
  assert.equal(detail.registrations[0].team_note, 'Back again');
  const audit = rows(`select details::text from public.audit_log where action = 'registration_note' and target_id = ${lit(s.id)}`);
  assert.equal(audit.length, 4);
  for (const [details] of audit) assert.deepEqual(JSON.parse(details), { event_id: e.id });
  // the note is never in a sign-up's email: no email function reads it (the search matches its words, answering has_note)
  const readers = rows(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%team_note%' order by 1`).map((x) => x[0]);
  assert.deepEqual(readers, ['admin_registration_json', 'admin_registration_note', 'admin_search']);
});

// ---------------------------------------------------------------- Today and search (fitted to step 23)

test('Today: an open event ahead with people still waiting and a spot free, nothing else', { skip }, async () => {
  const store = supabaseStore();
  const { staff } = actors();
  const mine = async (e) => (await store.waitlistToday()).filter((x) => x.slug === e.slug);
  const e = fullEvent();
  const a = await rpc('waitlist_join', joinArgs(e.slug));
  const b = await rpc('waitlist_join', joinArgs(e.slug));
  assert.deepEqual(await mine(e), [], 'full: no spot free');
  run(`update public.events set capacity = 3 where id = ${lit(e.id)}`);
  assert.deepEqual(await mine(e), [{ slug: e.slug, name: e.name, event_date: e.event_date, waiting: 2, spots_free: 2 }]);
  await store.waitlistOffer(staff, e.slug, [a.id]);
  assert.equal((await mine(e))[0].waiting, 2, 'offered a spot and not signed up: still waiting');
  await store.waitlistRemove(staff, b.id);
  assert.equal((await mine(e))[0].waiting, 1, 'a removed entry is not');
  await rpc('register_signup_v2', signupArgs(e.slug, a.email));
  assert.deepEqual(await mine(e), [], 'signed up: nobody waits');
  // not open, or its day gone: no row
  const c = fullEvent();
  await rpc('waitlist_join', joinArgs(c.slug));
  run(`update public.events set capacity = 5 where id = ${lit(c.id)}`);
  assert.equal((await mine(c)).length, 1);
  run(`update public.events set status = 'closed' where id = ${lit(c.id)}`);
  assert.deepEqual(await mine(c), [], 'closed');
  run(`update public.events set status = 'open', event_date = '2020-01-04' where id = ${lit(c.id)}`);
  assert.deepEqual(await mine(c), [], 'its day has gone');
  run(`update public.events set event_date = (now() at time zone 'America/New_York')::date where id = ${lit(c.id)}`);
  assert.equal((await mine(c)).length, 1, 'today still counts');
});

test('search: a person by every word of their sign-up\'s note (has_note, never the words); waitlist entries by name or address', { skip }, async () => {
  const store = supabaseStore();
  const { staff } = actors();
  const tag = uid().replace(/\d/g, (d) => 'ghijklmnop'[d]); // letters only, so each is one word
  const e = makeEvent();
  const s = makeSignup(e, { people: [['Marlow Kestrel', 'adult']] });
  await store.registrationNote(staff, s.id, `Needs the rämp${tag} at the north gate.`);
  const d = await store.search(`north RAMP${tag}`, 10);
  assert.equal(d.people.total, 1);
  assert.equal(d.people.items[0].registration_id, s.id);
  assert.equal(d.people.items[0].has_note, true);
  assert.doesNotMatch(JSON.stringify(d), /north gate/, 'the note\'s words never come back');
  assert.equal((await store.search(`ramp${tag} south`, 10)).people.total, 0, 'every word');
  // waitlist entries: by each word of the name, accents aside, or part of the address; a removed one is not found
  const f = fullEvent();
  const w = await rpc('waitlist_join', joinArgs(f.slug, { p_name: `Wrén ${tag}son`, p_email: `wren.${tag}@example.com` }));
  for (const q of [`wren ${tag}son`, `wren.${tag}@`]) {
    const hit = await store.search(q, 10);
    assert.equal(hit.waitlist.total, 1, q);
    assert.deepEqual(hit.waitlist.items[0], {
      id: w.id, name: `Wrén ${tag}son`, state: 'waiting', joined_at: hit.waitlist.items[0].joined_at,
      event: { slug: f.slug, name: f.name, event_date: f.event_date },
    }, q);
    assert.doesNotMatch(JSON.stringify(hit.waitlist), /@/, 'no address in the answer');
  }
  await store.waitlistRemove(staff, w.id);
  assert.equal((await store.search(`${tag}son`, 10)).waitlist.total, 0, 'removed');
});

// ---------------------------------------------------------------- locked down

test('0015 is locked down: RLS on the waitlist, every function security invoker with an empty search_path, service_role only', { skip }, async () => {
  assert.equal(value(`select relrowsecurity::text from pg_class where oid = 'public.waitlist'::regclass`), 'true');
  assert.deepEqual(rows(`select policyname from pg_policies where schemaname = 'public' and tablename = 'waitlist'`), []);
  for (const name of NEW_FUNCTIONS) {
    const r = rows(`select p.prosecdef::text, array_to_string(p.proconfig, ','),
                           has_function_privilege('anon', p.oid, 'execute')::text, has_function_privilege('authenticated', p.oid, 'execute')::text,
                           has_function_privilege('service_role', p.oid, 'execute')::text
                      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = ${lit(name)}`);
    assert.equal(r.length, 1, name);
    assert.deepEqual(r[0], ['false', 'search_path=""', 'false', 'false', 'true'], name);
  }
  for (const col of ['team_note', 'team_note_by', 'team_note_at']) {
    assert.equal(value(`select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'registrations' and column_name = ${lit(col)}`), '1', col);
  }
  const anon = anonClient();
  const read = await anon.from('waitlist').select('*').limit(1);
  assert.equal(read.error?.code, '42501');
  const call = await anon.rpc('waitlist_join', joinArgs('dec19'));
  assert.ok(call.error, 'the publishable key cannot join the waitlist directly');
});
