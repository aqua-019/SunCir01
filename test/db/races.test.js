// Races: the database functions lock what they change, so two requests at once end in one right state. Each race
// fires its calls together through the REST API with the secret key, as the server functions do, so they run on
// separate database connections at the same moment.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { skip, rows, value, lit, uid, actors, makeEvent, makeSignup, cleanup } from './helpers.js';

const { db } = skip ? {} : await import('../../lib/db.js');
const { supabaseStore } = skip ? {} : await import('../../lib/admin/store.js');

after(cleanup);

/** Sign-up arguments for register_signup_v2, as api/register.js sends them: one adult, no answers, no waiver. */
function signupArgs(slug, i) {
  return {
    p_request_id: randomUUID(), p_event_slug: slug,
    p_entrants: [{ full_name: `Racer ${i}`, division: 'adult' }],
    p_contact_email: `racer${i}.${uid()}@example.com`, p_contact_phone: null, p_news_opt_in: false,
    p_waiver_signed_name: `Racer ${i}`, p_guardian_confirmed: false, p_photo_permission: true, p_privacy_note: null,
    p_pass_code: `SC-R${i}${uid().slice(0, 2).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}`,
    p_total_cents: 2000, p_payment_status: 'unpaid', p_answers: [], p_form_version: null, p_waiver: null,
  };
}

test('five sign-ups for the last spot: exactly one wins, the others are told the event is full', { skip }, async () => {
  const ev = makeEvent({ capacity: 3 });
  makeSignup(ev, { people: [['First Taken', 'adult'], ['Second Taken', 'adult']], total: 4000 });
  const answers = await Promise.all([1, 2, 3, 4, 5].map((i) => db().rpc('register_signup_v2', signupArgs(ev.slug, i))));
  const won = answers.filter((a) => !a.error);
  const lost = answers.filter((a) => a.error);
  assert.equal(won.length, 1, 'one sign-up is saved');
  assert.deepEqual(lost.map((a) => a.error.message), ['event_full', 'event_full', 'event_full', 'event_full']);
  assert.equal(value(`select count(*) from public.entrants where event_id = ${lit(ev.id)}`), '3');
  assert.equal(value(`select count(*) from public.registrations where event_id = ${lit(ev.id)}`), '2');
});

test('two phones check in the same person at once: one check-in time, one audit row', { skip }, async () => {
  const { owner, staff } = actors();
  const store = supabaseStore();
  const ev = makeEvent();
  const s = makeSignup(ev, { people: [['Doubled Checkin', 'adult']] });
  const answers = await Promise.all([owner, staff].map((who) => store.checkin(who, { registrationId: s.id, entrantIds: null, checkedIn: true })));
  assert.deepEqual(answers.map((a) => a.changed).sort(), [0, 1], 'one call checks the person in, the other changes nothing');
  const [[at, by]] = rows(`select checked_in_at, checked_in_by from public.entrants where id = ${lit(s.entrants[0])}`);
  assert.ok(at && by, 'checked in once');
  // Both answers show the same, first time.
  assert.equal(new Set(answers.map((a) => a.registration.people[0].checked_in_at)).size, 1);
  assert.equal(value(`select count(*) from public.audit_log where action = 'checkin' and target_id = ${lit(s.id)}`), '1');
});

test('two saves of one event with the same updated_at: exactly one goes through', { skip }, async () => {
  const { owner } = actors();
  const store = supabaseStore();
  const ev = makeEvent();
  const names = ['Saved By Tab One', 'Saved By Tab Two'];
  const answers = await Promise.all(names.map((name) => store.updateEvent(owner, { slug: ev.slug, updatedAt: ev.updated_at, fields: { name } })));
  const ok = answers.filter((a) => a.changed === true);
  const refused = answers.filter((a) => a.changed_elsewhere === true);
  assert.equal(ok.length, 1, 'one save goes through');
  assert.equal(refused.length, 1, 'the other is told the event changed elsewhere');
  assert.equal(refused[0].changed, false);
  const winner = names[answers.indexOf(ok[0])];
  assert.equal(value(`select name from public.events where id = ${lit(ev.id)}`), winner);
  assert.equal(value(`select count(*) from public.audit_log where action = 'event_updated' and target_id = ${lit(ev.id)}`), '1');
});

test('three tabs press Continue on one message at once: no recipient is taken twice', { skip }, async () => {
  const { owner } = actors();
  const store = supabaseStore();
  const ev = makeEvent();
  const COUNT = 25;
  for (let i = 0; i < COUNT; i++) makeSignup(ev, { email: `queue${i}.${uid()}@e2e.sunset-circuit.local`, people: [[`Queued ${i}`, 'adult']] });
  const queued = await store.queueEmail(owner, {
    requestId: randomUUID(), slug: ev.slug, audience: 'all', ids: null, subject: 'Race test', body: 'One each.',
    includePass: false, expectedCount: COUNT,
  });
  assert.ok(queued.id, 'the message is queued');
  const takes = await Promise.all([1, 2, 3].map(() => store.takeEmail(owner, queued.id, 10)));
  const taken = takes.flatMap((t) => t.items.map((i) => i.recipient_id));
  assert.equal(taken.length, COUNT, 'all 25 are taken between the three');
  assert.equal(new Set(taken).size, COUNT, 'none twice');
  assert.equal(new Set(takes.flatMap((t) => t.items.map((i) => i.email.toLowerCase()))).size, COUNT);
  // A fourth press finds nothing left to take.
  assert.equal((await store.takeEmail(owner, queued.id, 10)).items.length, 0);
});
