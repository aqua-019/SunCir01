// The payments record (step 49, 0020_payments_record.sql) against the local stack: every way a sign-up's payment changes
// writes its entry in the same transaction, an entry is never changed or deleted, two phones make one, and the rows the
// migration makes from what was already paid are made once. That everything adds up is in payments-agree.test.js.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { entriesGoneSql } from '../../scripts/sql.mjs';
import { skip, rows, value, run, lit, uid, actors, makeEvent, makeSignup, cleanup } from './helpers.js';

const { db } = skip ? {} : await import('../../lib/db.js');
const { supabaseStore } = skip ? {} : await import('../../lib/admin/store.js');
const { payStore } = skip ? {} : await import('../../lib/pay/store.js');

const MIGRATION = readFileSync(new URL('../../supabase/migrations/0020_payments_record.sql', import.meta.url), 'utf8');
const START = MIGRATION.slice(MIGRATION.indexOf('-- start rows: begin'), MIGRATION.indexOf('-- start rows: end'));
const WAYS = ['cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other'];
const NEW = ['payment_entries_keep', 'payment_entry_in', 'payment_entry_back', 'payment_entry_left', 'payment_entry_standing',
  'payment_entry_json', 'admin_payment_entries', 'admin_payment_receipt', 'admin_registration_entries', 'admin_unpaid_signups'];
const REPLACED = ['admin_set_payment', 'admin_add_walk_up', 'pay_capture_record', 'pay_refund_record', 'admin_numbers_payments'];

after(cleanup);

const pay = (who, id, status, method = null, note = null) => supabaseStore().setPayment(who, { registrationId: id, status, method, note });
/** The sign-up's entries in the order they were written: "payment cash 2000". */
const entriesOf = (id) => rows(`select kind || ' ' || method || ' ' || amount_cents from public.payment_entries where registration_id = ${lit(id)} order by created_at`).map((r) => r[0]);
async function rpc(name, args) {
  const r = await db().rpc(name, args);
  if (r.error) throw r.error;
  return r.data;
}
/** A PayPal order made from the pay page, and its capture and refund as /api/pay records them. */
async function order(reg, { env = 'live', cents = 2000 } = {}) {
  const u = uid().toUpperCase();
  const passCode = value(`select pass_code from public.registrations where id = ${lit(reg)}`);
  const id = value(`insert into public.payments (registration_id, event_id, pass_code, environment, attempt, order_id, amount_cents)
    select r.id, r.event_id, r.pass_code, ${lit(env)}, 1, 'O${u}', ${cents} from public.registrations as r where r.id = ${lit(reg)} returning id`);
  return {
    id, order: `O${u}`, capture: `C${u}`, passCode,
    captured: (over = {}) => rpc('pay_capture_record', { p_order_id: `O${u}`, p_capture_id: `C${u}`, p_capture_status: 'COMPLETED', p_amount_cents: cents,
      p_currency: 'USD', p_fee_cents: 88, p_captured_at: '2026-11-20T18:30:00Z', p_environment: env, p_source: 'webhook', ...over }),
    refunded: (part, total) => rpc('pay_refund_record', { p_capture_id: `C${u}`, p_refund_cents: part, p_total_refunded_cents: total, p_currency: 'USD', p_environment: env }),
  };
}

test('0020: the table has RLS on, service_role reads and adds and nothing else; each function is service_role only, security invoker, an empty search_path', { skip }, () => {
  assert.equal(value(`select relrowsecurity from pg_class where oid = 'public.payment_entries'::regclass`), 't');
  const may = (role, what) => value(`select has_table_privilege('${role}', 'public.payment_entries', '${what}')`);
  for (const what of ['select', 'insert']) assert.equal(may('service_role', what), 't', what);
  for (const what of ['update', 'delete', 'truncate', 'references', 'trigger']) assert.equal(may('service_role', what), 'f', what);
  for (const role of ['anon', 'authenticated']) assert.equal(may(role, 'select, insert, update, delete, truncate'), 'f', role);
  const fns = rows(`select p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'),
                           has_function_privilege('service_role', p.oid, 'execute'), p.prosecdef, array_to_string(p.proconfig, ',')
                      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (${lit(`{${[...NEW, ...REPLACED].join(',')}}`)}::text[])`);
  assert.deepEqual(fns.map((r) => r[0]).sort(), [...NEW, ...REPLACED].sort(), 'each once: a replaced function has no twin with other arguments');
  for (const f of fns) assert.deepEqual(f.slice(1), ['f', 'f', 't', 'f', 'search_path=""'], f[0]);
  // An index on every foreign key, on happened_at and on method.
  const indexed = rows(`select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0] where i.indrelid = 'public.payment_entries'::regclass`).map((r) => r[0]);
  for (const c of ['registration_id', 'event_id', 'recorded_by', 'payment_id', 'corrects', 'happened_at', 'method']) assert.ok(indexed.includes(c), `${c} has an index`);
});

test('by hand: each way of paying, another way, refunded, undone, comp and paid again, each with its time, its person and its note', { skip }, async () => {
  const { owner, staff } = actors();
  const ev = makeEvent();
  const s = makeSignup(ev);

  // Paid by each method in turn: the first is a payment, every other a correction and a payment.
  let expected = [];
  for (const [i, way] of WAYS.entries()) {
    const r = await pay(staff, s.id, 'paid', way);
    assert.equal(r.changed, true);
    if (i) expected.push(`correction ${WAYS[i - 1]} 2000`);
    expected.push(`payment ${way} 2000`);
    assert.deepEqual(entriesOf(s.id), expected);
  }
  const count = expected.length;
  // The same again, and a new note alone, move no money.
  assert.equal((await pay(staff, s.id, 'paid', 'other')).changed, false);
  assert.equal((await pay(staff, s.id, 'paid', 'other', 'IOU torn up')).changed, true);
  assert.equal(entriesOf(s.id).length, count);

  await pay(owner, s.id, 'refunded', null, 'Rained out');
  await pay(owner, s.id, 'unpaid');
  await pay(owner, s.id, 'paid', 'cash', 'In an envelope');
  await pay(owner, s.id, 'comp');
  await pay(owner, s.id, 'paid', 'venmo');
  await pay(owner, s.id, 'unpaid');
  await pay(owner, s.id, 'comp');
  expected = [...expected, 'refund other 2000', 'payment cash 2000', 'correction cash 2000', 'payment venmo 2000', 'correction venmo 2000'];
  assert.deepEqual(entriesOf(s.id), expected, 'refunded to unpaid and comp to unpaid write nothing: nothing was left to take back');

  // Who, how, when and the note, and what each correction and refund names.
  const all = rows(`select e.kind, e.recorded_by, e.source, coalesce(e.note, ''), e.event_id, e.pass_code = r.pass_code, e.happened_at > now() - interval '5 minutes',
                           coalesce(b.kind || ' ' || b.method, '') = case when e.kind = 'payment' then '' else 'payment ' || e.method end
                      from public.payment_entries e join public.registrations r on r.id = e.registration_id left join public.payment_entries b on b.id = e.corrects
                     where e.registration_id = ${lit(s.id)} order by e.created_at`);
  for (const r of all) assert.deepEqual([r[2], r[4], r[5], r[6], r[7]], ['team', ev.id, 't', 't', 't']);
  assert.deepEqual([...new Set(all.slice(0, count).map((r) => r[1]))], [staff]);
  assert.deepEqual([...new Set(all.slice(count).map((r) => r[1]))], [owner]);
  assert.deepEqual(all.filter((r) => r[3]).map((r) => [r[0], r[3]]), [['refund', 'Rained out'], ['payment', 'In an envelope']]);
  // What it answers is what it answered: the sign-up, the totals and whether anything changed.
  assert.deepEqual(Object.keys(await pay(owner, s.id, 'comp')).sort(), ['changed', 'registration', 'totals']);
});

test('an entry cannot be changed or deleted, by the server or by the table’s owner; a removed sign-up and a removed event leave it standing without them', { skip }, async () => {
  const { owner } = actors();
  const ev = makeEvent();
  const s = makeSignup(ev);
  await pay(owner, s.id, 'paid', 'cash');
  const [[id, code]] = rows(`select id, pass_code from public.payment_entries where registration_id = ${lit(s.id)}`);
  // The server's own key: refused by privilege.
  for (const call of [db().from('payment_entries').update({ amount_cents: 1 }).eq('id', id), db().from('payment_entries').delete().eq('id', id)]) {
    assert.equal((await call).error?.code, '42501');
  }
  // The table's owner: refused by the trigger, whatever is changed, setting the sign-up to null too.
  for (const sql of ['set amount_cents = 1', "set note = 'x'", 'set registration_id = null', 'set event_id = null', 'set recorded_by = null']) {
    assert.throws(() => run(`update public.payment_entries ${sql} where id = ${lit(id)}`), /payment_entry_fixed/, sql);
  }
  assert.throws(() => run(`delete from public.payment_entries where id = ${lit(id)}`), /payment_entry_fixed/);
  // The staff member who recorded it stays too.
  assert.throws(() => run(`delete from public.staff where id = ${lit(owner)}`), /payment_entries_recorded_by_fkey/);

  const before = value('select count(*) from public.payment_entries');
  await supabaseStore().removeRegistration(owner, { registrationId: s.id, reason: 'A test', expected: 'paid' });
  const now = () => rows(`select coalesce(registration_id::text, '-'), coalesce(event_id::text, '-'), pass_code, amount_cents from public.payment_entries where id = ${lit(id)}`)[0];
  assert.deepEqual(now(), ['-', ev.id, code, '2000'], 'the sign-up is gone, the entry is not');
  assert.equal(value('select count(*) from public.payment_entries'), before, 'a removal writes nothing');
  run(`delete from public.events where id = ${lit(ev.id)}`);
  assert.deepEqual(now(), ['-', '-', code, '2000']);
  run(`begin; ${entriesGoneSql(`e.id = ${lit(id)}`)} commit;`);
});

test('two phones pay the same sign-up at once: one entry; two different ways: one stands', { skip }, async () => {
  const { owner, staff } = actors();
  const ev = makeEvent();
  for (let i = 0; i < 5; i++) {
    const same = makeSignup(ev);
    const answers = await Promise.all([owner, staff, owner, staff].map((who) => pay(who, same.id, 'paid', 'cash')));
    assert.equal(answers.filter((a) => a.changed).length, 1);
    assert.deepEqual(entriesOf(same.id), ['payment cash 2000']);

    const two = makeSignup(ev);
    await Promise.all([pay(owner, two.id, 'paid', 'cash'), pay(staff, two.id, 'paid', 'venmo')]);
    const [[method]] = rows(`select payment_method from public.registrations where id = ${lit(two.id)}`);
    const first = method === 'cash' ? 'venmo' : 'cash';
    assert.deepEqual(entriesOf(two.id), [`payment ${first} 2000`, `correction ${first} 2000`, `payment ${method} 2000`]);
  }
});

test('a walk-up paid at the door is one payment; one that pays later is none, and the same request again adds nothing', { skip }, async () => {
  const { staff } = actors();
  const ev = makeEvent();
  const args = (method) => ({
    p_actor: staff, p_request_id: crypto.randomUUID(), p_event_slug: ev.slug, p_entrants: [{ full_name: 'Door Payer', division: 'adult' }],
    p_contact_email: `door.${uid()}@example.com`, p_contact_phone: null, p_news_opt_in: false, p_waiver_signed_name: 'Door Payer',
    p_guardian_confirmed: false, p_photo_permission: true, p_pass_code: `SC-W${uid().slice(0, 3).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}`,
    p_total_cents: 2000, p_payment_status: 'unpaid', p_answers: [], p_form_version: null, p_waiver: null, p_paid_method: method, p_check_in: true,
  });
  const paid = args('zelle');
  const first = await rpc('admin_add_walk_up', paid);
  assert.equal((await rpc('admin_add_walk_up', paid)).replayed, true);
  assert.deepEqual(entriesOf(first.registration_id), ['payment zelle 2000']);
  assert.equal(value(`select recorded_by from public.payment_entries where registration_id = ${lit(first.registration_id)}`), staff);
  const later = await rpc('admin_add_walk_up', args(null));
  assert.deepEqual(entriesOf(later.registration_id), []);
});

test('PayPal: a capture and its refunds, in part and whole, with PayPal’s time and nobody’s name; the same news twice adds nothing', { skip }, async () => {
  const ev = makeEvent();
  const s = makeSignup(ev);
  const o = await order(s.id);
  assert.equal((await o.captured()).outcome, 'paid');
  assert.equal((await o.captured()).changed, false);
  assert.deepEqual(rows(`select kind, method, amount_cents, happened_at = '2026-11-20T18:30:00Z', coalesce(recorded_by::text, '-'), source, payment_id from public.payment_entries where registration_id = ${lit(s.id)}`),
    [['payment', 'paypal', '2000', 't', '-', 'paypal', o.id]]);
  assert.equal((await o.refunded(500, 500)).outcome, 'flagged');
  assert.equal((await o.refunded(500, 500)).changed, false);
  assert.equal(value(`select payment_status from public.registrations where id = ${lit(s.id)}`), 'paid');
  assert.equal((await o.refunded(1500, 2000)).signup_refunded, true);
  assert.deepEqual(entriesOf(s.id), ['payment paypal 2000', 'refund paypal 500', 'refund paypal 1500']);
});

// Step 52: read as someone trying to cheat it.
test('a refund larger than the payment: no more goes out of the record than came in, from PayPal and by hand', { skip }, async () => {
  const { owner } = actors();
  const ev = makeEvent();
  const s = makeSignup(ev);
  const o = await order(s.id);
  await o.captured();
  assert.equal((await o.refunded(500, 500)).outcome, 'flagged');
  assert.equal((await o.refunded(99999, 99999)).signup_refunded, true);
  assert.equal((await o.refunded(99999, 199998)).changed, true, 'PayPal may say so again');
  assert.deepEqual(entriesOf(s.id), ['payment paypal 2000', 'refund paypal 500', 'refund paypal 1500']);
  await assert.rejects(pay(owner, s.id, 'refunded', 'cash'), 'nothing is left to refund by hand');
  assert.equal(value(`select count(*) from public.payment_entries where registration_id = ${lit(s.id)}`), '3');
});

test('a sandbox payment on a real sign-up: flagged as a test, the sign-up still owes, and the record has nothing', { skip }, async () => {
  const ev = makeEvent();
  const s = makeSignup(ev, { email: `t.${uid()}@personal-mail.net` });
  const o = await order(s.id, { env: 'sandbox' });
  const d = await o.captured();
  assert.deepEqual([d.outcome, d.flag], ['test', 'sandbox_real_signup']);
  assert.equal((await o.refunded(2000, 2000)).signup_refunded, false);
  assert.equal(value(`select payment_status from public.registrations where id = ${lit(s.id)}`), 'unpaid');
  assert.deepEqual(entriesOf(s.id), []);
});

// docs/payments.md's own words (step 52), run as Aqua would in Supabase, and put back.
test('emptying the record before launch: refused while a sign-up has entries, and one line for each event shows what is in it', { skip }, async () => {
  const { owner } = actors();
  const name = `Demo ${uid()}`;
  const ev = makeEvent({ name });
  const s = makeSignup(ev);
  await pay(owner, s.id, 'paid', 'venmo');
  const code = value(`select pass_code from public.registrations where id = ${lit(s.id)}`);
  const [look, empty] = [...readFileSync(new URL('../../docs/payments.md', import.meta.url), 'utf8').matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]);
  assert.match(look, /^select/);
  assert.ok(rows(look).some((r) => r[0] === name && r[1] === 'venmo' && r[5] === '20.00' && r.at(-1) === '1'));
  const gone = 'delete from public.registrations where id in (select registration_id from public.payment_entries);';
  const left = (first) => value(`begin; ${first} ${empty} select count(*) from public.payment_entries; rollback;`);
  assert.throws(() => left(''), /Not emptied/, 'a sign-up that is still there');
  // In this transaction every entry is the team's own, or one live payment.
  const by = (source) => `${gone} alter table public.payment_entries disable trigger payment_entries_keep; update public.payment_entries set source = 'team'; ${source}
    alter table public.payment_entries enable trigger payment_entries_keep;`;
  assert.throws(() => left(by(`update public.payment_entries set source = 'paypal', recorded_by = null where pass_code = ${lit(code)};`)), /Not emptied/, 'live money');
  assert.equal(left(by('')), '0');
  assert.deepEqual(entriesOf(s.id), ['payment venmo 2000'], 'put back');
});

test('PayPal and the team at once: what one took back, the other does not take back again', { skip }, async () => {
  const { owner } = actors();
  const ev = makeEvent();
  // Marked refunded by hand first, then PayPal says so.
  const a = makeSignup(ev);
  const oa = await order(a.id);
  await oa.captured();
  await oa.refunded(500, 500);
  await pay(owner, a.id, 'refunded');
  await oa.refunded(1500, 2000);
  assert.deepEqual(entriesOf(a.id), ['payment paypal 2000', 'refund paypal 500', 'refund paypal 1500']);
  // Moved to cash by hand after a part refund, then refunded whole in PayPal: the cash stands.
  const b = makeSignup(ev);
  const ob = await order(b.id);
  await ob.captured();
  await ob.refunded(500, 500);
  await pay(owner, b.id, 'paid', 'cash');
  await ob.refunded(1500, 2000);
  assert.deepEqual(entriesOf(b.id), ['payment paypal 2000', 'refund paypal 500', 'correction paypal 1500', 'payment cash 2000']);
});

test('PayPal money a sign-up did not owe waits outside the record until it is given back; money for a removed sign-up is in it', { skip }, async () => {
  const { owner } = actors();
  const ev = makeEvent();
  const twice = makeSignup(ev);
  const o = await order(twice.id);
  await pay(owner, twice.id, 'paid', 'cash');
  assert.equal((await o.captured()).flag, 'already_paid');
  assert.deepEqual(entriesOf(twice.id), ['payment cash 2000']);
  await o.refunded(500, 500);
  assert.deepEqual(entriesOf(twice.id), ['payment cash 2000']);
  await o.refunded(1500, 2000);
  assert.deepEqual(entriesOf(twice.id), ['payment cash 2000', 'payment paypal 2000', 'refund paypal 2000'], 'settled: both are in the record');

  const gone = makeSignup(ev);
  const g = await order(gone.id);
  await supabaseStore().removeRegistration(owner, { registrationId: gone.id, reason: 'A test', expected: 'unpaid' });
  assert.equal((await g.captured()).flag, 'signup_removed');
  const of = () => rows(`select kind || ' ' || amount_cents || ' ' || (registration_id is null) from public.payment_entries where pass_code = ${lit(g.passCode)} order by created_at`).map((r) => r[0]);
  assert.deepEqual(of(), ['payment 2000 true']);
  await g.refunded(2000, 2000);
  assert.deepEqual(of(), ['payment 2000 true', 'refund 2000 true']);

  // Captured and given back before the site heard of it: both, and the sign-up still owes.
  const late = makeSignup(ev);
  const l = await order(late.id);
  await l.captured({ p_capture_status: 'REFUNDED' });
  assert.deepEqual(entriesOf(late.id), ['payment paypal 2000', 'refund paypal 2000']);
  assert.equal(value(`select payment_status from public.registrations where id = ${lit(late.id)}`), 'unpaid');
});

test('a refund from the portal reads its payment and its notes, and writes PayPal’s word as nobody’s (step 50)', { skip }, async () => {
  const { owner } = actors();
  const ev = makeEvent(), s = makeSignup(ev), store = supabaseStore();
  const o = await order(s.id);
  await o.captured();
  const p = await store.paypalPayment(o.id);
  assert.deepEqual([p.id, p.capture_id, p.captured_cents, p.refunded_cents, p.environment, p.status, p.captured_currency], [o.id, o.capture, 2000, 0, 'live', 'completed', 'USD']);
  assert.deepEqual(p.registrations, { payment_status: 'paid', payment_ref: o.capture });
  assert.deepEqual([(await store.paypalCapture(o.capture)).id, await store.paypalCapture('NOPE'), await store.paypalPayment(ev.id)], [o.id, null, null]);

  // An owner's press is theirs; what PayPal says about it is nobody's. Newest first.
  await store.audit(owner, 'payment_refund_asked', 'payment', o.id, { before_cents: 0 });
  await store.refundNote('payment_refund_pending', o.id, { before_cents: 0, amount_cents: 500, try: 0, refund_id: 'R1' });
  await store.refundNote('payment_refund_failed', o.id, { before_cents: 0, amount_cents: 500, try: 0, refund_id: 'R1', reason: 'failed' });
  await store.refundNote('payment_refund_arrived', o.id, { before_cents: 0, amount_cents: 500, try: 1, refund_id: 'R2', asked_by: owner });
  const notes = await store.refundNotes(o.id);
  assert.deepEqual(notes.map((n) => [n.action, n.target_id, n.details.refund_id ?? null, n.staff_id]), [
    ['payment_refund_arrived', o.id, 'R2', null], ['payment_refund_failed', o.id, 'R1', null], ['payment_refund_pending', o.id, 'R1', null], ['payment_refund_asked', o.id, null, owner]]);
  assert.ok((await store.refundNotes()).some((n) => n.target_id === o.id));
  assert.deepEqual(rows(`select action, coalesce(staff_id::text, '-') from public.audit_log where target_id = ${lit(o.id)} and action like 'payment_refund_%' order by created_at`),
    [['payment_refund_asked', owner], ['payment_refund_pending', '-'], ['payment_refund_failed', '-'], ['payment_refund_arrived', '-']]);

  assert.equal((await store.refundRecord({ captureId: o.capture, refundCents: 500, totalRefundedCents: 500, currency: 'USD', env: 'live' })).outcome, 'flagged');
  assert.deepEqual(entriesOf(s.id), ['payment paypal 2000', 'refund paypal 500']);
  // The webhook clears the flag of a part an owner asked for here, as that owner.
  assert.equal((await store.resolvePayment(owner, o.id)).changed, true);
  assert.equal(value(`select flag_resolved_by from public.payments where id = ${lit(o.id)}`), owner);
  // The sign-up removed: its payment is still found by the pass code, and stands with no sign-up.
  await rpc('admin_remove_registration', { p_actor: owner, p_registration_id: s.id }).catch(() => run(`delete from public.registrations where id = ${lit(s.id)}`));
  const left = await store.paypalPaymentsOf(o.passCode);
  assert.deepEqual(left.map((x) => [x.id, x.registrations, x.refunded_cents]), [[o.id, null, 500]]);
});

test('the pay page’s receipt: its event’s address and sunset, by the pay token and by PayPal’s order (step 50)', { skip }, async () => {
  const ev = makeEvent(), s = makeSignup(ev), store = payStore();
  run(`update public.events set sunset_time = '20:28' where id = ${lit(ev.id)}`);
  const o = await order(s.id), slug = value(`select slug from public.events where id = ${lit(ev.id)}`);
  const token = value(`select pay_token from public.registrations where id = ${lit(s.id)}`), orderId = value(`select order_id from public.payments where id = ${lit(o.id)}`);
  assert.deepEqual(await store.sunsetOf({ token }), { slug, sunset_time: '20:28:00' });
  assert.deepEqual(await store.sunsetOf({ orderId }), { slug, sunset_time: '20:28:00' });
  assert.equal(await store.sunsetOf({ token: '0'.repeat(64) }), null);
});

test('a sandbox payment is never in the record, nor its refund, nor what the team does to it', { skip }, async () => {
  const { owner } = actors();
  const ev = makeEvent();
  const s = makeSignup(ev, { email: `t.${uid()}@example.com` });
  const o = await order(s.id, { env: 'sandbox' });
  assert.equal((await o.captured()).outcome, 'paid');
  await pay(owner, s.id, 'paid', 'paypal', 'A note');
  await o.refunded(500, 500);
  await pay(owner, s.id, 'refunded');
  await pay(owner, s.id, 'unpaid');
  assert.deepEqual(entriesOf(s.id), []);
  // Real money by hand after it is.
  await pay(owner, s.id, 'paid', 'cash');
  assert.deepEqual(entriesOf(s.id), ['payment cash 2000']);
});

test('the start rows: every sign-up already paid or refunded and every live PayPal payment without its sign-up, with its own time and person; run twice, once', { skip }, async () => {
  const { owner, staff } = actors();
  run(START); // anything the other tests left paid straight into the tables
  const ev = makeEvent();
  const [cash, back, online, part, sandbox, removed, unpaid] = [
    makeSignup(ev, { status: 'paid', method: 'cash' }), makeSignup(ev, { status: 'refunded', method: 'venmo' }), makeSignup(ev), makeSignup(ev), makeSignup(ev), makeSignup(ev), makeSignup(ev)];
  run(`update public.registrations set paid_at = '2026-10-03T19:38:00Z', paid_by = ${lit(staff)}, payment_note = 'Exact change' where id = ${lit(cash.id)};
       update public.registrations set paid_at = '2026-10-03T19:40:00Z', paid_by = ${lit(staff)} where id = ${lit(back.id)};
       insert into public.audit_log (created_at, staff_id, action, target_type, target_id, details)
       values ('2026-10-05T12:00:00Z', ${lit(owner)}, 'payment', 'registration', ${lit(back.id)}, '{"from": "paid", "to": "refunded"}'),
              ('2026-10-06T12:00:00Z', ${lit(staff)}, 'payment', 'registration', ${lit(back.id)}, '{"from": "refunded", "to": "refunded"}');`);
  const orders = { online: await order(online.id), part: await order(part.id), sandbox: await order(sandbox.id, { env: 'sandbox' }), removed: await order(removed.id) };
  for (const o of Object.values(orders)) await o.captured();
  await orders.part.refunded(500, 500);
  await supabaseStore().removeRegistration(owner, { registrationId: removed.id, reason: 'A test', expected: 'paid' });
  // As production is before 0020: none of these has an entry yet.
  run(`begin; ${entriesGoneSql(`e.event_id = ${lit(ev.id)}`)} commit;`);

  const made = () => rows(`select coalesce(e.registration_id::text, '-'), e.kind, e.method, e.amount_cents, to_char(e.happened_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI'),
      coalesce(e.recorded_by::text, '-'), e.source, coalesce(e.payment_id::text, '-'), coalesce(e.note, '-'), e.corrects is not null
      from public.payment_entries e where e.event_id = ${lit(ev.id)} order by e.registration_id is null, e.pass_code, e.kind`);
  const total = () => value('select count(*) from public.payment_entries');
  const before = Number(total());
  run(START);
  const got = made();
  const of = (id) => got.filter((r) => r[0] === id).map((r) => r.slice(1));
  const captured = '2026-11-20 18:30';
  assert.deepEqual(of(cash.id), [['payment', 'cash', '2000', '2026-10-03 19:38', staff, 'start', '-', 'Exact change', 'f']]);
  assert.deepEqual(of(back.id), [['payment', 'venmo', '2000', '2026-10-03 19:40', staff, 'start', '-', '-', 'f'], ['refund', 'venmo', '2000', '2026-10-05 12:00', owner, 'start', '-', '-', 't']]);
  assert.deepEqual(of(online.id), [['payment', 'paypal', '2000', captured, '-', 'start', orders.online.id, '-', 'f']]);
  assert.deepEqual(of(part.id).map((r) => [r[0], r[2], r[4]]), [['payment', '2000', '-'], ['refund', '500', '-']]);
  assert.deepEqual(of('-'), [['payment', 'paypal', '2000', captured, '-', 'start', orders.removed.id, '-', 'f']]);
  assert.deepEqual([of(sandbox.id), of(unpaid.id)], [[], []]);
  assert.equal(Number(total()), before + 7);

  run(START);
  run(START);
  assert.deepEqual(made(), got, 'run again, it adds nothing and changes nothing');
  assert.equal(Number(total()), before + 7);
});
