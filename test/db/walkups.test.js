// Walk-ups at the door (migration 0014) against the local stack: admin_add_walk_up saves the sign-up through
// register_signup_v2 (its price check and its capacity lock unchanged), then the payment and the check-in, marks the
// sign-up a walk-up and writes one audit row with ids and counts only, all in one transaction; a repeated request id
// answers the first walk-up. Calls go through lib/admin/store.js with the secret key, as POST walkup does.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { skip, rows, value, run, lit, uid, actors, makeEvent, makeSignup, cleanup, refusal } from './helpers.js';
import { waiverSha } from '../../lib/forms.js';
import { priceSignup } from '../../lib/fees.js';
import { newPassCode } from '../../lib/passcode.js';

const { supabaseStore } = skip ? {} : await import('../../lib/admin/store.js');

after(cleanup);

function wording(tag = uid()) {
  const title = `dbt-${tag} Waiver and release`;
  const text = `I take part in the dbt-${tag} event at my own risk.`;
  const full = `The full waiver for dbt-${tag}.\n\nEvery word of it.`;
  return { sha256: waiverSha(title, text, full), title, text, full };
}

/** What POST walkup hands the store: the reader's value, priced from the event row as the handler prices it. */
function walkUp(event, { people = [['Walk Up Adult', 'adult'], ['Walk Up Youth', 'youth']], method = 'cash', checkIn = true, total, requestId = randomUUID() } = {}) {
  const list = people.map(([name, division]) => ({ name, division, answers: [] }));
  const price = priceSignup(event, list);
  return {
    requestId, eventSlug: event.slug, people: list, email: `walkup.${uid()}@example.com`, phone: null, newsOptIn: false,
    waiverName: people[0][0], guardianConfirmed: list.some((p) => p.division === 'youth'), photoPermission: true,
    passCode: newPassCode(), totalCents: total ?? price.total_cents, paymentStatus: price.payment_status, answers: [],
    formVersion: 0, waiver: wording(), method: price.payment_status === 'unpaid' ? method : null, checkIn,
  };
}

const call = (actor, w) => supabaseStore().addWalkUp(actor, w);

test('a walk-up: priced from the event, paid by cash and checked in, marked a walk-up, the waiver word for word', { skip }, async () => {
  const { staff } = actors();
  const ev = makeEvent();
  const w = walkUp(ev);
  const d = await call(staff, w);
  assert.equal(d.replayed, false);
  assert.equal(d.pass_code, w.passCode);
  const reg = d.registration;
  assert.equal(reg.walk_up, true);
  assert.equal(reg.total_cents, 3000);
  assert.equal(reg.payment_status, 'paid');
  assert.equal(reg.payment_method, 'cash');
  assert.ok(reg.paid_at);
  assert.equal(reg.paid_by, 'Jordan Saltmarsh');
  assert.deepEqual(reg.people.map((p) => p.checked_in_by), ['Jordan Saltmarsh', 'Jordan Saltmarsh']);
  assert.deepEqual(reg.people.map((p) => [p.name, !!p.checked_in_at]), [['Walk Up Adult', true], ['Walk Up Youth', true]]);
  assert.equal(d.totals.checked_in, 2);
  // the row as saved: who took the payment and who checked them in is the team member who added it
  assert.deepEqual(rows(`select walk_up::text, payment_status, payment_method, paid_by = ${lit(staff)}, total_cents from public.registrations where id = ${lit(d.registration_id)}`),
    [['true', 'paid', 'cash', 't', '3000']]);
  assert.deepEqual(rows(`select full_name, checked_in_by = ${lit(staff)} from public.entrants where registration_id = ${lit(d.registration_id)} order by seq`),
    [['Walk Up Adult', 't'], ['Walk Up Youth', 't']]);
  // the waiver the person read, word for word, as the public sign-up saves it
  // (the full text has line breaks, which psql's rows would split, so it is compared in the database)
  assert.deepEqual(rows(`select w.title, w.text, (w.full_text = ${lit(w.waiver.full)})::text, w.sha256 from public.registrations r join public.waiver_texts w on w.id = r.waiver_id where r.id = ${lit(d.registration_id)}`),
    [[w.waiver.title, w.waiver.text, 'true', w.waiver.sha256]]);
  assert.equal(value(`select waiver_signed_name from public.registrations where id = ${lit(d.registration_id)}`), 'Walk Up Adult');
});

test('the audit row: who added it, ids and counts only, never a name or an address', { skip }, async () => {
  const { owner } = actors();
  const ev = makeEvent();
  const w = walkUp(ev, { people: [['Audit Person', 'adult']], method: null, checkIn: false });
  const d = await call(owner, w);
  const audit = rows(`select staff_id = ${lit(owner)}, target_type, target_id, details::text from public.audit_log where action = 'walk_up_added' and target_id = ${lit(d.registration_id)}`);
  assert.equal(audit.length, 1);
  assert.equal(audit[0][0], 't');
  assert.equal(audit[0][1], 'registration');
  const details = JSON.parse(audit[0][3]);
  assert.deepEqual(Object.keys(details).sort(), ['adults', 'checked_in', 'event_id', 'paid_cents', 'people', 'total_cents', 'youth']);
  assert.deepEqual(details, { event_id: ev.id, people: 1, adults: 1, youth: 0, total_cents: 2000, paid_cents: 0, checked_in: 0 });
  assert.doesNotMatch(audit[0][3], /Audit Person|@|SC-/);
  // pays later and not checked in: unpaid, nobody in
  assert.equal(d.registration.payment_status, 'unpaid');
  assert.equal(d.registration.payment_method, null);
  assert.equal(d.registration.people[0].checked_in_at, null);
});

test('a repeated request id answers the first walk-up; a public sign-up\'s request id is a conflict', { skip }, async () => {
  const { staff } = actors();
  const ev = makeEvent();
  const w = walkUp(ev);
  const first = await call(staff, w);
  const again = await call(staff, { ...w, passCode: newPassCode() });
  assert.equal(again.replayed, true);
  assert.equal(again.registration_id, first.registration_id);
  assert.equal(again.pass_code, first.pass_code);
  assert.equal(value(`select count(*) from public.registrations where event_id = ${lit(ev.id)}`), '1');
  assert.equal(value(`select count(*) from public.audit_log where action = 'walk_up_added' and target_id = ${lit(first.registration_id)}`), '1');
  // the same id from the public form: the sign-up is not a walk-up, so it is not answered as one
  const pub = walkUp(ev, { method: null, checkIn: false });
  const { db } = await import('../../lib/db.js');
  const { error } = await db().rpc('register_signup_v2', {
    p_request_id: pub.requestId, p_event_slug: ev.slug, p_entrants: pub.people.map((p) => ({ full_name: p.name, division: p.division, answers: [] })),
    p_contact_email: pub.email, p_contact_phone: null, p_news_opt_in: false, p_waiver_signed_name: pub.waiverName,
    p_guardian_confirmed: true, p_photo_permission: true, p_privacy_note: null, p_pass_code: pub.passCode,
    p_total_cents: pub.totalCents, p_payment_status: pub.paymentStatus, p_answers: [], p_form_version: 0, p_waiver: pub.waiver,
  });
  assert.equal(error, null);
  assert.equal(await refusal(call(staff, { ...pub, passCode: newPassCode() })), 'request_conflict');
});

test('the price comes from the event row: a total that is not the event\'s is refused, price_changed', { skip }, async () => {
  const { staff } = actors();
  const ev = makeEvent({ fee_adult_cents: 2500 });
  assert.equal(await refusal(call(staff, walkUp(ev, { total: 100 }))), 'price_changed');
  assert.equal(value(`select count(*) from public.registrations where event_id = ${lit(ev.id)}`), '0');
  const free = makeEvent({ kind: 'free', fee_adult_cents: 0, fee_youth_cents: 0 });
  const d = await call(staff, walkUp(free));
  assert.equal(d.registration.payment_status, 'free');
  assert.equal(d.registration.payment_method, null, 'nothing to pay takes no method');
});

test('capacity holds: a full event refuses a walk-up as it refuses a sign-up, with the places left', { skip }, async () => {
  const { staff } = actors();
  const ev = makeEvent({ capacity: 3 });
  makeSignup(ev, { people: [['Already One', 'adult'], ['Already Two', 'adult']] });
  try {
    await call(staff, walkUp(ev));
    assert.fail('a walk-up of two fitted into one place');
  } catch (err) {
    assert.equal(err.code, 'P0001');
    assert.equal(err.message, 'event_full');
    assert.equal(err.details, '1');
  }
  const one = await call(staff, walkUp(ev, { people: [['Last Place', 'adult']] }));
  assert.equal(one.totals.spots_left, 0);
  assert.equal(await refusal(call(staff, walkUp(ev, { people: [['Too Late', 'adult']] }))), 'event_full');
  // a draft is no event, and a past one is not open, as on the public form
  assert.equal(await refusal(call(staff, walkUp(makeEvent({ status: 'draft' })))), 'event_not_found');
  assert.equal(await refusal(call(staff, walkUp(makeEvent({ event_date: '2020-01-04', status: 'past' })))), 'event_not_open');
});

test('one transaction: when the audit row cannot be written, no sign-up, payment or check-in is left', { skip }, async () => {
  const { staff } = actors();
  const ev = makeEvent();
  const tag = `dbt_fail_${uid()}`;
  run(`create function public.${tag}() returns trigger language plpgsql set search_path = '' as $$
         begin raise exception using errcode = 'P0001', message = 'dbt_audit_down'; end $$;
       create trigger ${tag} before insert on public.audit_log for each row when (new.action = 'walk_up_added') execute function public.${tag}();`);
  try {
    const w = walkUp(ev);
    assert.equal(await refusal(call(staff, w)), 'dbt_audit_down');
    assert.equal(value(`select count(*) from public.registrations where event_id = ${lit(ev.id)}`), '0');
    assert.equal(value(`select count(*) from public.entrants where event_id = ${lit(ev.id)}`), '0');
  } finally {
    run(`drop trigger ${tag} on public.audit_log; drop function public.${tag}();`);
  }
  // and with the audit row back, the same walk-up goes in whole
  const d = await call(staff, walkUp(ev));
  assert.equal(d.registration.payment_status, 'paid');
});

test('refused before anything is saved: an inactive team member, a method that is not one, a method with nothing to pay', { skip }, async () => {
  const { staff } = actors();
  const ev = makeEvent();
  assert.equal(await refusal(call(randomUUID(), walkUp(ev))), 'not_on_team');
  assert.equal(await refusal(call(staff, { ...walkUp(ev), method: 'iou' })), 'invalid_admin_call');
  const free = makeEvent({ kind: 'free', fee_adult_cents: 0, fee_youth_cents: 0 });
  assert.equal(await refusal(call(staff, { ...walkUp(free), method: 'cash' })), 'invalid_admin_call');
  assert.equal(await refusal(call(staff, { ...walkUp(ev), checkIn: null })), 'invalid_admin_call');
  assert.equal(value(`select count(*) from public.registrations where event_id in (${lit(ev.id)}, ${lit(free.id)})`), '0');
});

test('locked down: only service_role executes admin_add_walk_up; walk_up is in every sign-up the portal reads', { skip }, () => {
  const fn = 'public.admin_add_walk_up(uuid, uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, integer, text, jsonb, integer, jsonb, text, boolean)';
  for (const role of ['anon', 'authenticated']) {
    assert.equal(value(`select has_function_privilege('${role}', '${fn}', 'execute')::text`), 'false', role);
  }
  assert.equal(value(`select has_function_privilege('service_role', '${fn}', 'execute')::text`), 'true');
  assert.deepEqual(rows(`select prosecdef::text, array_to_string(proconfig, ',') from pg_proc where proname = 'admin_add_walk_up'`), [['false', 'search_path=""']]);
  assert.deepEqual(rows(`select column_default, is_nullable, data_type from information_schema.columns where table_schema = 'public' and table_name = 'registrations' and column_name = 'walk_up'`),
    [['false', 'NO', 'boolean']]);
  const ev = makeEvent();
  const s = makeSignup(ev);
  assert.equal(value(`select (public.admin_registration_json(${lit(s.id)}) ->> 'walk_up')`), 'false');
});
