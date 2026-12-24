// Step 26 (migration 0016): replies with their email, handing a message to a teammate, a booking request's stages,
// a volunteer's state, the bookings list, the volunteer audience, the audit rows (ids and codes only), what goes when a
// message is deleted, and the new table and functions locked down.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { skip, rows, value, run, lit, uid, actors, makeEvent, makeSignup, cleanup, refusal, anonClient } from './helpers.js';

const { supabaseStore } = skip ? {} : await import('../../lib/admin/store.js');

// Every message a test makes, removed at the end (with its replies; its reply emails are removed too).
const made = [];
after(() => {
  if (skip) return;
  if (made.length) {
    const ids = made.map(lit).join(', ');
    run(`begin;
      delete from public.email_log_recipients where log_id in (select id from public.email_log where message_id in (${ids}));
      delete from public.email_log where message_id in (${ids});
      delete from public.messages where id in (${ids});
      delete from public.audit_log where target_type = 'message' and target_id in (${ids});
      commit;`);
  }
  cleanup();
});

/** A message saved straight into the table: a contact message unless told otherwise. */
function message({ kind = 'contact', name = `Dbt Sender ${uid()}`, email = `dbt.${uid()}@example.com`, body = 'A question.', details = {}, event = null, registration = null } = {}) {
  const id = value(`insert into public.messages (kind, from_name, from_email, body, details, event_id, registration_id)
    values (${lit(kind)}, ${lit(name)}, ${lit(email)}, ${lit(body)}, ${lit(JSON.stringify(details))}::jsonb, ${lit(event?.id)}, ${lit(registration)})
    returning id`);
  made.push(id);
  return id;
}

const audit = (id, action) => rows(`select staff_id, details::text from public.audit_log
  where target_type = 'message' and target_id = ${lit(id)} and action = ${lit(action)} order by created_at`);
const BOOKING = { what: 'school', date: '2030-03-06', city: 'Tampa', people: 40, pay: 'host', extras: [], estimate_cents: 0 };

test('reply: saved with its email, queued once under reply/<message>/<request>, and the message read', { skip }, async () => {
  const { staff } = actors();
  const store = supabaseStore();
  const id = message({ email: `Dbt.Reply.${uid()}@example.com` });
  const requestId = randomUUID();
  const t = await store.replyMessage(staff, { id, requestId, subject: 'Re: your message to Sunset Circuit', body: 'Park on 2nd Ave.' });
  assert.equal(t.replayed, false);
  assert.equal(t.item.idempotency_key, `reply/${id}/${requestId}`);
  assert.equal(t.item.email, value(`select from_email from public.messages where id = ${lit(id)}`), 'to that message\'s address only');
  assert.equal(t.message.status, 'read', 'replying reads the message');
  assert.equal(t.message.replies.length, 1);
  assert.equal(t.message.replies[0].by.id, staff);
  assert.equal(t.message.replies[0].email.status, 'queued');

  const log = rows(`select l.kind, l.sent_by, l.recipient_count, l.subject, l.body, l.request_id, (select count(*) from public.email_log_recipients x where x.log_id = l.id)
    from public.email_log l where l.message_id = ${lit(id)}`);
  assert.deepEqual(log, [['reply', staff, '1', 'Re: your message to Sunset Circuit', 'Park on 2nd Ave.', requestId, '1']]);
  assert.deepEqual(rows(`select subject, body, staff_id, request_id from public.message_replies where message_id = ${lit(id)}`),
    [['Re: your message to Sunset Circuit', 'Park on 2nd Ave.', staff, requestId]]);

  // How it went is the reply's email status.
  await store.emailResult({ recipientId: t.item.recipient_id, claim: t.claim, status: 'sent', providerId: 'dbt-provider', errorCode: null, httpStatus: 200, subject: null, body: null });
  const extras = await store.messagesExtras([id]);
  assert.equal(extras[id].replies[0].email.status, 'sent');

  // The same request again answers the first reply and sends nothing more.
  const again = await store.replyMessage(staff, { id, requestId, subject: 'Re: your message to Sunset Circuit', body: 'Park on 2nd Ave.' });
  assert.deepEqual([again.replayed, again.reply_id, again.status], [true, t.reply_id, 'sent']);
  assert.equal(value(`select count(*) from public.message_replies where message_id = ${lit(id)}`), '1');
  assert.equal(value(`select count(*) from public.email_log where message_id = ${lit(id)}`), '1');
  // The same request id for another message is a conflict.
  assert.equal(await refusal(store.replyMessage(staff, { id: message(), requestId, subject: 'Re: x', body: 'y' })), 'request_conflict');

  // The audit rows: ids and codes only, never the words.
  const replied = audit(id, 'message_replied');
  assert.equal(replied.length, 1);
  assert.deepEqual(Object.keys(JSON.parse(replied[0][1])).sort(), ['email_id', 'reply_id']);
  assert.doesNotMatch(replied[0][1], /Park|Re: your/);
  assert.deepEqual(audit(id, 'message_status').map((r) => JSON.parse(r[1])), [{ from: 'new', to: 'read' }]);
});

test('reply: never to a claim or a message with no address, and a blank reply is refused', { skip }, async () => {
  const { owner } = actors();
  const store = supabaseStore();
  const claim = message({ kind: 'claim', email: null, details: { result_id: randomUUID(), challenge: 'pushups', value: 10 } });
  assert.equal(await refusal(store.replyMessage(owner, { id: claim, requestId: randomUUID(), subject: 'Re: x', body: 'y' })), 'message_no_reply');
  const none = message({ email: null });
  assert.equal(await refusal(store.replyMessage(owner, { id: none, requestId: randomUUID(), subject: 'Re: x', body: 'y' })), 'message_no_reply');
  const id = message();
  assert.equal(await refusal(store.replyMessage(owner, { id, requestId: randomUUID(), subject: 'Re: x', body: '   ' })), 'invalid_admin_call');
  assert.equal(await refusal(store.replyMessage(owner, { id, requestId: randomUUID(), subject: 'Re: x', body: 'x'.repeat(5001) })), 'invalid_admin_call');
  assert.equal(await refusal(store.replyMessage(owner, { id: randomUUID(), requestId: randomUUID(), subject: 'Re: x', body: 'y' })), 'message_not_found');
  assert.equal(value(`select count(*) from public.message_replies where message_id in (${[claim, none, id].map(lit).join(', ')})`), '0');
  assert.equal(value(`select status from public.messages where id = ${lit(id)}`), 'new');
});

test('hand to: a teammate, yourself, then nobody; one audit row per change; an unknown teammate is refused', { skip }, async () => {
  const { owner, staff } = actors();
  const store = supabaseStore();
  const id = message();
  const a = await store.assignMessage(owner, { id, to: staff });
  assert.equal(a.changed, true);
  assert.equal(a.message.assigned.to.id, staff);
  assert.equal(a.message.assigned.by.id, owner);
  assert.ok(a.message.assigned.at);
  assert.deepEqual(rows(`select assigned_to, assigned_by, assigned_at is not null from public.messages where id = ${lit(id)}`), [[staff, owner, 't']]);
  assert.equal((await store.assignMessage(owner, { id, to: staff })).changed, false, 'the same again changes nothing');
  // Take it: the owner takes it from them (theirs already, Take it would change nothing)
  assert.equal((await store.assignMessage(staff, { id, to: staff })).changed, false);
  const mine = await store.assignMessage(owner, { id, to: owner });
  assert.equal(mine.changed, true);
  assert.deepEqual([mine.message.assigned.to.id, mine.message.assigned.by.id], [owner, owner]);
  // Nobody
  const nobody = await store.assignMessage(staff, { id, to: null });
  assert.equal(nobody.message.assigned, null);
  assert.deepEqual(rows(`select assigned_to, assigned_by, assigned_at from public.messages where id = ${lit(id)}`), [['', '', '']]);
  assert.deepEqual(audit(id, 'message_assigned').map((r) => JSON.parse(r[1])), [{ from: null, to: staff }, { from: staff, to: owner }, { from: owner, to: null }]);
  assert.equal(await refusal(store.assignMessage(owner, { id, to: randomUUID() })), 'staff_not_found');
  // handed to someone, then not: the check holds
  assert.match(String(await refusal(Promise.resolve().then(() => run(`update public.messages set assigned_to = ${lit(staff)} where id = ${lit(id)}`)))), /messages_assigned_check/);
  // the active team, for the list
  const team = await store.teammates();
  assert.ok(team.some((p) => p.id === owner && p.role === 'owner') && team.some((p) => p.id === staff && p.role === 'staff'));
});

test('stages: only a booking request has them; Booked takes a day, a start and a price; the checks hold', { skip }, async () => {
  const { staff } = actors();
  const store = supabaseStore();
  const id = message({ kind: 'booking', details: BOOKING });
  assert.equal((await store.messagesExtras([id]))[id].stage, 'new');
  assert.equal((await store.stageMessage(staff, { id, stage: 'talking', day: null, start: null, priceCents: null })).message.stage, 'talking');
  assert.equal(await refusal(store.stageMessage(staff, { id, stage: 'booked', day: null, start: '16:00', priceCents: null })), 'invalid_admin_call');
  assert.equal(await refusal(store.stageMessage(staff, { id, stage: 'talking', day: '2030-03-06', start: null, priceCents: null })), 'invalid_admin_call');
  assert.equal(await refusal(store.stageMessage(staff, { id, stage: 'booked', day: '2030-03-06', start: '16:00', priceCents: -1 })), 'invalid_admin_call');
  const b = await store.stageMessage(staff, { id, stage: 'booked', day: '2030-03-06', start: '16:00', priceCents: 35000 });
  assert.equal(b.changed, true);
  assert.deepEqual({ ...b.message.booked, at: undefined }, { at: undefined, day: '2030-03-06', start: '16:00', end: '17:00', price_cents: 35000 });
  assert.deepEqual(rows(`select stage, price_cents, to_char(booked_for at time zone 'America/New_York', 'YYYY-MM-DD HH24:MI') from public.messages where id = ${lit(id)}`),
    [['booked', '35000', '2030-03-06 16:00']]);
  // late in the evening, the hour runs past midnight
  const late = await store.stageMessage(staff, { id, stage: 'booked', day: '2030-03-06', start: '23:30', priceCents: null });
  assert.deepEqual([late.message.booked.end, late.message.booked.price_cents], ['00:30', null]);
  // back to New takes the day and the price away
  await store.stageMessage(staff, { id, stage: 'new', day: null, start: null, priceCents: null });
  assert.deepEqual(rows(`select stage, booked_for, price_cents from public.messages where id = ${lit(id)}`), [['', '', '']]);
  assert.deepEqual(audit(id, 'message_stage').map((r) => JSON.parse(r[1])),
    [{ from: 'new', to: 'talking' }, { from: 'talking', to: 'booked' }, { from: 'booked', to: 'booked' }, { from: 'booked', to: 'new' }]);
  assert.ok(audit(id, 'message_stage').every((r) => !/2030|35000|16:00/.test(r[1])), 'no day, time or price in the audit');
  // not a booking
  const contact = message();
  assert.equal(await refusal(store.stageMessage(staff, { id: contact, stage: 'talking', day: null, start: null, priceCents: null })), 'not_a_booking');
  // the table's checks, whatever writes to it
  const bad = (sql) => refusal(Promise.resolve().then(() => run(sql)));
  assert.match(String(await bad(`update public.messages set stage = 'talking' where id = ${lit(contact)}`)), /messages_stage_check/);
  assert.match(String(await bad(`update public.messages set stage = 'booked' where id = ${lit(id)}`)), /messages_booked_for_check/);
  assert.match(String(await bad(`update public.messages set stage = 'booked', booked_for = '2030-03-06 16:00:30-05' where id = ${lit(id)}`)), /messages_booked_for_check/);
  assert.match(String(await bad(`update public.messages set price_cents = 100 where id = ${lit(id)}`)), /messages_price_cents_check/);
  assert.match(String(await bad(`update public.messages set stage = 'booked', booked_for = '2030-03-06 16:00-05', price_cents = 10000001 where id = ${lit(id)}`)), /messages_price_cents_check/);
});

test('bookings: those to come soonest first, then past ones latest first, with how many', { skip }, async () => {
  const { owner } = actors();
  const store = supabaseStore();
  const book = async (day, start) => {
    const id = message({ kind: 'booking', details: BOOKING });
    await store.stageMessage(owner, { id, stage: 'booked', day, start, priceCents: null });
    return id;
  };
  const later = await book('2099-06-02', '10:00');
  const sooner = await book('2099-06-01', '09:00');
  const old = await book('2001-05-01', '12:00');
  const older = await book('2000-05-01', '12:00');
  message({ kind: 'booking', details: BOOKING }); // not booked: in neither list
  const d = await store.bookings(200);
  const up = d.upcoming.map((m) => m.id).filter((x) => [later, sooner].includes(x));
  assert.deepEqual(up, [sooner, later]);
  const past = d.past.map((m) => m.id).filter((x) => [old, older].includes(x));
  assert.deepEqual(past, [old, older]);
  assert.ok(d.past_count >= 2);
  assert.ok(d.upcoming.every((m) => m.kind === 'booking' && m.booked && m.stage === 'booked'));
  assert.equal((await store.bookings(1)).past.length, 1, 'the past list is cut to the limit asked');
});

test('volunteers: Offered, Confirmed and Not needed; the list by event; the email audience; the public counts', { skip }, async () => {
  const { staff } = actors();
  const store = supabaseStore();
  const ev = makeEvent();
  const shared = `dbt.vol.${uid()}@e2e.sunset-circuit.local`;
  const a = message({ kind: 'volunteer', event: ev, email: shared, details: { role: 'timers' } });
  const b = message({ kind: 'volunteer', event: ev, email: shared.toUpperCase(), details: { role: 'setup' } });
  const c = message({ kind: 'volunteer', event: ev, email: `dbt.c.${uid()}@e2e.sunset-circuit.local`, details: { role: 'timers' } });
  assert.equal((await store.volunteerMessage(staff, { id: a, state: 'confirmed' })).message.volunteer_state, 'confirmed');
  await store.volunteerMessage(staff, { id: c, state: 'not_needed' });
  // Today's next event (step 37): how many are confirmed, and where it is; from step 48 its own sunset time, or null
  run(`update public.events set venue = 'Oceanfront Park', city = 'Jacksonville Beach, FL' where slug = ${lit(ev.slug)}`);
  const aheadOf = async (day) => (await store.upcoming(day)).find((e) => e.slug === ev.slug);
  assert.deepEqual(await aheadOf(ev.event_date), { slug: ev.slug, venue: 'Oceanfront Park', city: 'Jacksonville Beach, FL', sunset_time: null, confirmed: 1 });
  run(`update public.events set sunset_time = '19:52' where slug = ${lit(ev.slug)}`);
  assert.equal((await aheadOf(ev.event_date)).sunset_time, '19:52:00');
  assert.equal(await aheadOf('2999-01-01'), undefined, 'a day after it');
  assert.deepEqual(rows(`select volunteer_state from public.messages where id in (${lit(a)}, ${lit(b)}, ${lit(c)}) order by created_at`), [['confirmed'], [''], ['not_needed']]);
  // back to Offered is no state at all
  await store.volunteerMessage(staff, { id: c, state: 'offered' });
  assert.equal(value(`select volunteer_state is null from public.messages where id = ${lit(c)}`), 't');
  assert.deepEqual(audit(c, 'message_volunteer').map((r) => JSON.parse(r[1])), [{ from: 'offered', to: 'not_needed' }, { from: 'not_needed', to: 'offered' }]);
  assert.equal((await store.volunteerMessage(staff, { id: c, state: 'offered' })).changed, false);
  assert.equal(await refusal(store.volunteerMessage(staff, { id: message(), state: 'confirmed' })), 'not_a_volunteer');
  assert.equal(await refusal(store.volunteerMessage(staff, { id: a, state: 'maybe' })), 'invalid_admin_call');
  assert.match(String(await refusal(Promise.resolve().then(() => run(`update public.messages set volunteer_state = 'confirmed' where id = ${lit(made[0])}`)))), /messages_volunteer_state_check/);

  // the list: every offer on the event, oldest first
  const list = await store.eventVolunteers(ev.slug);
  assert.equal(list.event.slug, ev.slug);
  assert.deepEqual(list.offers.map((o) => o.id), [a, b, c]);
  assert.equal(await refusal(store.eventVolunteers('dbt-none-here')), 'event_not_found');

  // the audience: one row per address, the confirmed ones or every offer
  const aud = (who) => rows(`select lower(email), reserved from public.admin_email_audience(${lit(ev.id)}, ${lit(who)}, '{}'::uuid[]) order by 1`);
  assert.deepEqual(aud('volunteers_confirmed'), [[shared.toLowerCase(), 'f']]);
  assert.equal(aud('volunteers').length, 2, 'two addresses for three offers');
  // the sign-up audiences are as they were
  makeSignup(ev, { email: `dbt.s.${uid()}@e2e.sunset-circuit.local` });
  assert.equal(aud('all').length, 1);

  // the public counts still count every offer, whatever its state
  const counts = rows(`select role, volunteers from public.list_volunteer_counts() where slug = ${lit(ev.slug)} order by role`);
  assert.deepEqual(counts, [['setup', '1'], ['timers', '2']]);
});

test('deleting a message takes its replies; their email records lose the address and the words', { skip }, async () => {
  const { owner } = actors();
  const store = supabaseStore();
  // a privacy note that came in with a sign-up, answered, then the sign-up removed
  const ev = makeEvent();
  const s = makeSignup(ev);
  const note = message({ kind: 'privacy', event: ev, registration: s.id, email: s.email, body: 'No photos please.' });
  const t = await store.replyMessage(owner, { id: note, requestId: randomUUID(), subject: 'Re: your note', body: 'Noted, no photos.' });
  const log = value(`select id from public.email_log where message_id = ${lit(note)}`);
  await store.removeRegistration(owner, { registrationId: s.id, reason: 'Asked to be removed', expected: null });
  assert.equal(value(`select count(*) from public.messages where id = ${lit(note)}`), '0');
  assert.equal(value(`select count(*) from public.message_replies where id = ${lit(t.reply_id)}`), '0');
  assert.deepEqual(rows(`select subject, body, erased_at is not null from public.email_log where id = ${lit(log)}`), [['', '', 't']]);
  assert.deepEqual(rows(`select email, status, error_code from public.email_log_recipients where log_id = ${lit(log)}`), [['', 'skipped', 'message_removed']]);
});

test('Mine: the messages handed to you and not done, with their count; the filters as 0013 has them', { skip }, async () => {
  const { owner, staff } = actors();
  const store = supabaseStore();
  const mineOf = async (who, over = {}) => store.listMessagesV2({ staffId: who, kind: null, status: null, mine: true, beforeAt: null, beforeId: null, limit: 200, ...over });
  const before = (await mineOf(staff)).counts.mine;
  const open = message({ kind: 'booking', details: BOOKING });
  const done = message();
  const theirs = message();
  await store.assignMessage(owner, { id: open, to: staff });
  await store.assignMessage(owner, { id: done, to: staff });
  await store.assignMessage(staff, { id: theirs, to: owner });
  run(`update public.messages set status = 'done' where id = ${lit(done)}`);

  const d = await mineOf(staff);
  const ids = d.messages.map((m) => m.id);
  assert.ok(ids.includes(open), 'handed to them and not done');
  assert.ok(!ids.includes(done), 'done is not theirs to do any more');
  assert.ok(!ids.includes(theirs), 'handed to someone else');
  assert.deepEqual(d.counts.mine, { total: before.total + 1, new: before.new + 1 });
  for (const k of ['all', 'contact', 'privacy', 'booking', 'volunteer', 'claim']) assert.ok(d.counts[k], `${k}: the step 23 counts too`);
  // with a kind: Mine and that kind
  assert.ok((await mineOf(staff, { kind: 'booking' })).messages.some((m) => m.id === open));
  assert.ok(!(await mineOf(staff, { kind: 'contact' })).messages.some((m) => m.id === open));
  // the owner's Mine is theirs
  assert.ok((await mineOf(owner)).messages.some((m) => m.id === theirs));
  // without Mine: the same list as 0013's filter
  const all = await store.listMessagesV2({ staffId: staff, kind: 'booking', status: 'new', mine: false, beforeAt: null, beforeId: null, limit: 5 });
  const old = await store.listMessagesFiltered({ kind: 'booking', status: 'new', beforeAt: null, beforeId: null, limit: 5 });
  assert.deepEqual(all.messages.map((m) => m.id), old.messages.map((m) => m.id));
  assert.equal(await refusal(mineOf(staff, { kind: 'spam' })), 'invalid_admin_call');
  assert.equal(await refusal(mineOf(null)), 'invalid_admin_call');
});

test('Today: handed to you, booking requests waiting for an answer, and volunteers to confirm per event ahead', { skip }, async () => {
  const { owner, staff } = actors();
  const store = supabaseStore();
  const before = await store.messagesToday(staff);
  const ownerBefore = await store.messagesToday(owner);
  // a booking request, New with no reply: waiting; talking about it, or a reply, and it is not
  const waiting = message({ kind: 'booking', details: BOOKING });
  const talking = message({ kind: 'booking', details: BOOKING });
  const replied = message({ kind: 'booking', details: BOOKING });
  await store.stageMessage(staff, { id: talking, stage: 'talking', day: null, start: null, priceCents: null });
  await store.replyMessage(staff, { id: replied, requestId: randomUUID(), subject: 'Re: your booking', body: 'We can come.' });
  await store.assignMessage(owner, { id: waiting, to: staff });
  // volunteers: on an event ahead, Offered ones only; on a past event, none
  const ahead = makeEvent();
  const gone = makeEvent({ event_date: '2020-10-05', status: 'past' });
  message({ kind: 'volunteer', event: ahead, details: { role: 'timers' } });
  const sure = message({ kind: 'volunteer', event: ahead, details: { role: 'setup' } });
  message({ kind: 'volunteer', event: ahead, details: { role: 'setup' } });
  message({ kind: 'volunteer', event: gone, details: { role: 'timers' } });
  await store.volunteerMessage(staff, { id: sure, state: 'confirmed' });

  const t = await store.messagesToday(staff);
  assert.equal(t.mine, before.mine + 1);
  assert.equal(t.bookings, before.bookings + 1, 'only the one with no stage and no reply');
  assert.deepEqual(t.volunteers.find((v) => v.slug === ahead.slug), { slug: ahead.slug, event_date: ahead.event_date, to_confirm: 2 });
  assert.equal(t.volunteers.some((v) => v.slug === gone.slug), false, 'not a past event');
  assert.equal((await store.messagesToday(owner)).mine, ownerBefore.mine, 'each person\'s own count');
  // done: neither handed to you nor waiting
  run(`update public.messages set status = 'done' where id = ${lit(waiting)}`);
  const after2 = await store.messagesToday(staff);
  assert.deepEqual([after2.mine, after2.bookings], [before.mine, before.bookings]);
});

test('search: a message is found by the words of a reply the team sent to it, and only that message', { skip }, async () => {
  const { staff } = actors();
  const store = supabaseStore();
  const word = `zephyr${uid()}`.toLowerCase().replace(/[^a-z]/g, '');
  const id = message({ body: 'Where do we park?' });
  const other = message({ body: 'Where do we park?' });
  assert.equal((await store.search(word, 10)).messages.total, 0);
  await store.replyMessage(staff, { id, requestId: randomUUID(), subject: 'Re: parking', body: `Park on 2nd Ave by the ${word} sign. Café opens at 3.` });
  const found = await store.search(word, 10);
  assert.deepEqual(found.messages.items.map((m) => m.id), [id]);
  assert.equal(found.messages.items[0].line, 'Where do we park?', 'the message\'s own first line, never the reply\'s');
  // every word, in any order, accents or none, in the subject or the body
  assert.deepEqual((await store.search(`cafe ${word} parking`, 10)).messages.items.map((m) => m.id), [id]);
  assert.equal((await store.search(`${word} nowhere`, 10)).messages.total, 0);
  assert.ok(!(await store.search(word, 10)).messages.items.some((m) => m.id === other));
});

test('locked down: the new table and functions are the server\'s only', { skip }, async () => {
  for (const role of ['anon', 'authenticated']) {
    for (const p of ['select', 'insert', 'update', 'delete']) {
      assert.equal(value(`select has_table_privilege(${lit(role)}, 'public.message_replies', ${lit(p)})`), 'f', `${role} ${p}`);
    }
  }
  assert.equal(value(`select relrowsecurity from pg_class where oid = 'public.message_replies'::regclass`), 't');
  assert.equal(value(`select count(*) from pg_policies where tablename = 'message_replies'`), '0');
  const fns = ['admin_message_extras', 'admin_messages_extras', 'admin_message_json', 'admin_teammates', 'admin_message_reply',
    'admin_message_assign', 'admin_message_stage', 'admin_message_volunteer', 'admin_bookings', 'admin_event_volunteers', 'messages_erase_replies',
    'admin_list_messages_v2', 'admin_messages_today', 'admin_search'];
  for (const f of fns) {
    const r = rows(`select p.prosecdef, p.proconfig::text,
        has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'),
        has_function_privilege('service_role', p.oid, 'execute')
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = ${lit(f)}`);
    assert.equal(r.length, 1, `${f} exists once`);
    assert.deepEqual(r[0], ['f', '{"search_path=\\"\\""}', 'f', 'f', 't'], f);
  }
  const anon = anonClient();
  const { error: read } = await anon.from('message_replies').select('id').limit(1);
  assert.ok(read, 'anon cannot read replies');
  const { error: call } = await anon.rpc('admin_bookings', { p_past_limit: 1 });
  assert.ok(call, 'anon cannot list bookings');
});
