// Bitcoin invoices (step 51, 0021_bitcoin_invoices.sql) against the local stack: the rules of docs/bitcoin.md where they
// are held, under the sign-up's row lock. One open invoice at a time and never beside PayPal's; paid only from unpaid; what
// does not fit is flagged; the same news twice does nothing; dev never pays a real sign-up; a payment is in the record.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { skip, rows, value, run, lit, uid, actors, makeEvent, makeSignup, cleanup } from './helpers.js';

const { db } = skip ? {} : await import('../../lib/db.js');
const { supabaseStore } = skip ? {} : await import('../../lib/admin/store.js');

const NEW = ['bitcoin_invoice_json', 'bitcoin_signup', 'bitcoin_invoice_made', 'bitcoin_close', 'bitcoin_close_paypal', 'bitcoin_change', 'bitcoin_entry_back', 'admin_bitcoin_resolve'];
const REPLACED = ['pay_start', 'pay_order_created', 'admin_set_payment', 'admin_numbers_payments'];
const PAID_AT = '2026-12-20T18:30:00+00:00';

after(cleanup);

async function rpc(name, args) {
  const r = await db().rpc(name, args);
  if (r.error) throw r.error;
  return r.data;
}
const pay = (who, id, status, method = null, note = null) => supabaseStore().setPayment(who, { registrationId: id, status, method, note });
const signup = (id, env = 'live') => rpc('bitcoin_signup', { p_token: null, p_registration_id: id, p_environment: env });
const row = (id) => Object.fromEntries(rows(`select key, value from public.bitcoin_invoices as b, jsonb_each_text(to_jsonb(b)) where b.id = ${lit(id)}`).map(([k, v]) => [k, v || null]));
const reg = (id) => rows(`select payment_status, payment_method, coalesce(payment_ref, '-'), coalesce(paid_by::text, '-') from public.registrations where id = ${lit(id)}`)[0];
const entriesOf = (code) => rows(`select kind || ' ' || method || ' ' || amount_cents || ' ' || source from public.payment_entries where pass_code = ${lit(code)} order by created_at`).map((r) => r[0]);
const auditOf = (id) => rows(`select action from public.audit_log where target_id = ${lit(id)} order by created_at`).map((r) => r[0]);
const eventsOf = (id) => rows(`select status || ' ' || outcome from public.bitcoin_events where invoice_id = ${lit(id)} order by created_at`).map((r) => r[0]);

/** An invoice made for a sign-up, and what the service then says of it. */
async function invoice(regId, { env = 'live', cents = 2000, sats = 20000, attempt = 1 } = {}) {
  const id = randomUUID(), service = randomUUID();
  const made = await rpc('bitcoin_invoice_made', { p_id: id, p_registration_id: regId, p_environment: env, p_attempt: attempt, p_service_id: service,
    p_amount_cents: cents, p_amount_sats: sats, p_expires_at: '2030-01-01T00:15:00Z' });
  const says = (status, over = {}) => rpc('bitcoin_change', { p_service_id: service, p_invoice_id: id, p_environment: env, p_status: status, p_amount_sats: sats,
    p_missing_sats: status === 'underpaid' ? 7500 : null, p_network: status === 'expired' ? null : 'onchain', p_paid_at: status === 'paid' ? PAID_AT : null, p_source: 'notice', ...over });
  return { id, service, made, says };
}
async function order(regId, { env = 'live', cents = 2000, attempt = 1 } = {}) {
  const u = uid().toUpperCase();
  const made = await rpc('pay_order_created', { p_registration_id: regId, p_environment: env, p_attempt: attempt, p_order_id: `O${u}`, p_order_status: 'PAYER_ACTION_REQUIRED', p_amount_cents: cents, p_currency: 'USD' });
  return {
    id: made.payment_id, order: `O${u}`, made,
    captured: () => rpc('pay_capture_record', { p_order_id: `O${u}`, p_capture_id: `C${u}`, p_capture_status: 'COMPLETED', p_amount_cents: cents, p_currency: 'USD', p_fee_cents: 88, p_captured_at: PAID_AT, p_environment: env, p_source: 'webhook' }),
  };
}
const orderStatus = (o) => value(`select status from public.payments where order_id = ${lit(o.order)}`);

test('0021: RLS on, no privilege for the browser’s roles, no delete for the server, and each function service_role only', { skip }, () => {
  for (const [table, may] of [['bitcoin_invoices', ['select', 'insert', 'update']], ['bitcoin_events', ['select', 'insert']]]) {
    assert.equal(value(`select relrowsecurity from pg_class where oid = 'public.${table}'::regclass`), 't');
    for (const what of ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) {
      assert.equal(value(`select has_table_privilege('service_role', 'public.${table}', '${what}')`), may.includes(what) ? 't' : 'f', `${table} ${what}`);
    }
    for (const role of ['anon', 'authenticated']) assert.equal(value(`select has_table_privilege('${role}', 'public.${table}', 'select, insert, update, delete, truncate')`), 'f');
    const indexed = rows(`select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0] where i.indrelid = 'public.${table}'::regclass`).map((r) => r[0]);
    const keys = rows(`select a.attname from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] where c.contype = 'f' and c.conrelid = 'public.${table}'::regclass`).map((r) => r[0]);
    assert.ok(keys.length);
    for (const k of keys) assert.ok(indexed.includes(k), `${table}.${k} has an index`);
  }
  for (const role of ['anon', 'authenticated']) assert.equal(value(`select has_sequence_privilege('${role}', 'public.bitcoin_invoices_number_seq', 'usage, select, update')`), 'f');
  const fns = rows(`select p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'),
                           has_function_privilege('service_role', p.oid, 'execute'), p.prosecdef, array_to_string(p.proconfig, ',')
                      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (${lit(`{${[...NEW, ...REPLACED].join(',')}}`)}::text[])`);
  assert.deepEqual(fns.map((r) => r[0]).sort(), [...NEW, ...REPLACED].sort(), 'each once');
  for (const f of fns) assert.deepEqual(f.slice(1), ['f', 'f', 't', 'f', 'search_path=""'], f[0]);
});

test('what is kept of an invoice: no text, no address, nothing about who paid', { skip }, () => {
  const columns = (t) => rows(`select column_name from information_schema.columns where table_schema = 'public' and table_name = '${t}' order by 1`).map((r) => r[0]);
  assert.deepEqual(columns('bitcoin_invoices'), ['amount_cents', 'amount_sats', 'attempt', 'created_at', 'environment', 'event_id', 'expires_at', 'flag_reason', 'flag_resolved_at',
    'flag_resolved_by', 'flagged_at', 'id', 'missing_sats', 'network', 'number', 'paid_at', 'pass_code', 'registration_id', 'seen_at', 'service_id', 'status', 'updated_at']);
  assert.deepEqual(columns('bitcoin_events'), ['created_at', 'id', 'invoice_id', 'missing_sats', 'outcome', 'source', 'status']);
});

test('paid: the sign-up is paid by nobody, in bitcoin, and in the record once; the same change twice does nothing', { skip }, async () => {
  const ev = makeEvent(), s = makeSignup(ev);
  const before = await signup(s.id);
  assert.deepEqual([before.payable, before.invoice, before.next_attempt, before.amount_cents], [true, null, 1, 2000]);
  const i = await invoice(s.id);
  assert.equal(i.made.payable, true);
  assert.equal((await signup(s.id)).invoice.status, 'waiting');
  assert.equal((await i.says('waiting')).changed, false);
  assert.equal((await i.says('seen')).outcome, 'seen');
  assert.equal((await i.says('seen')).changed, false);
  assert.equal(reg(s.id)[0], 'unpaid', 'seen is not paid');
  const [a, b] = await Promise.all([i.says('paid'), i.says('paid', { p_source: 'page' })]);
  assert.deepEqual([a.changed, b.changed].sort(), [false, true], 'the page and the notification at once: one of them');
  assert.deepEqual(reg(s.id), ['paid', 'bitcoin', i.service, '-']);
  assert.deepEqual(entriesOf(before.pass_code), ['payment bitcoin 2000 bitcoin']);
  assert.equal(value(`select happened_at = ${lit(PAID_AT)} from public.payment_entries where registration_id = ${lit(s.id)}`), 't');
  assert.deepEqual(eventsOf(i.id), ['seen seen', 'paid paid'], 'one row for each change');
  assert.deepEqual(auditOf(i.id), ['bitcoin_started', 'bitcoin_seen', 'bitcoin_paid']);
  const now = await signup(s.id);
  assert.deepEqual([now.payable, now.reason, now.invoice.paid_this, now.invoice.network, now.invoice.amount_sats], [false, 'not_unpaid', true, 'onchain', 20000]);
  for (const late of ['seen', 'expired', 'failed', 'underpaid']) assert.equal((await i.says(late)).changed, false, `${late} after paid`);
  assert.equal((await rpc('bitcoin_signup', { p_token: value(`select pay_token from public.registrations where id = ${lit(s.id)}`), p_registration_id: null, p_environment: 'live' })).registration_id, s.id);
});

test('a notification for another site’s charge, or for this one’s in the other environment, touches nothing', { skip }, async () => {
  const s = makeSignup(makeEvent()), i = await invoice(s.id);
  assert.equal((await i.says('paid', { p_service_id: randomUUID() })).outcome, 'not_ours');
  assert.equal((await i.says('paid', { p_invoice_id: randomUUID() })).outcome, 'not_ours');
  assert.equal((await i.says('paid', { p_environment: 'dev' })).outcome, 'not_ours');
  assert.equal(reg(s.id)[0], 'unpaid');
  assert.equal(row(i.id).status, 'waiting');
});

test('one open invoice at a time: the newer one closes the older, two at once leave one, and the index holds it', { skip }, async () => {
  const s = makeSignup(makeEvent());
  const a = await invoice(s.id), b = await invoice(s.id, { attempt: 2 });
  assert.deepEqual([row(a.id).status, row(b.id).status], ['closed', 'waiting']);
  assert.deepEqual(auditOf(a.id), ['bitcoin_started', 'bitcoin_closed']);
  await Promise.all([invoice(s.id, { attempt: 3 }), invoice(s.id, { attempt: 4 })]);
  assert.equal(value(`select count(*) from public.bitcoin_invoices where registration_id = ${lit(s.id)} and status in ('waiting', 'seen', 'underpaid')`), '1');
  assert.throws(() => run(`update public.bitcoin_invoices set status = 'waiting' where registration_id = ${lit(s.id)}`), /one_open/);
});

test('PayPal and Bitcoin are never both open: starting one closes the other, in its own environment only', { skip }, async () => {
  const s = makeSignup(makeEvent());
  const o = await order(s.id), test1 = await order(s.id, { env: 'sandbox' });
  const i = await invoice(s.id);
  assert.deepEqual([orderStatus(o), orderStatus(test1)], ['voided', 'created'], 'a live invoice leaves the sandbox order alone');
  assert.deepEqual(auditOf(o.id), ['payment_started', 'payment_voided']);
  assert.equal((await rpc('pay_capture_begin', { p_order_id: o.order, p_environment: 'live' })).reason, 'not_open', 'and is never captured');
  const dev = await invoice(s.id, { env: 'dev' });
  await order(s.id, { attempt: 2 });
  assert.deepEqual([row(i.id).status, row(dev.id).status], ['closed', 'waiting']);

  // Money on its way cannot be closed: PayPal waits.
  const t = makeSignup(makeEvent()), seen = await invoice(t.id);
  await seen.says('seen');
  const token = value(`select pay_token from public.registrations where id = ${lit(t.id)}`);
  assert.equal((await rpc('pay_start', { p_token: token, p_environment: 'live' })).reason, 'bitcoin');
  assert.equal((await rpc('pay_start', { p_token: token, p_environment: 'sandbox' })).payable, true);
  const beside = await order(t.id);
  assert.deepEqual([beside.made.payable, orderStatus(beside), row(seen.id).status], [false, 'voided', 'seen']);
  const again = await invoice(t.id, { attempt: 2 });
  assert.deepEqual([again.made.payable, row(again.id).status], [false, 'closed']);
});

test('both services paid at once: the first pays the sign-up, the second is flagged, and the record has one', { skip }, async () => {
  for (let n = 0; n < 6; n++) {
    const s = makeSignup(makeEvent()), code = value(`select pass_code from public.registrations where id = ${lit(s.id)}`);
    const o = await order(s.id), i = await invoice(s.id);
    const [p, b] = await Promise.all([o.captured(), i.says('paid')]);
    assert.deepEqual([p.flag, b.flag].sort(), ['already_paid', null].sort());
    const by = b.flag ? 'paypal' : 'bitcoin';
    assert.equal(reg(s.id)[1], by);
    assert.deepEqual(entriesOf(code), [`payment ${by} 2000 ${by}`]);
  }
});

test('a payment seen on-chain and then dropped: the sign-up waits for good, and marking it by hand or removing it is the way out', { skip }, async () => {
  const { owner } = actors();
  const s = makeSignup(makeEvent()), i = await invoice(s.id);
  await i.says('seen');
  assert.equal(orderStatus(await order(s.id)), 'voided', 'PayPal cannot be started beside it');
  assert.equal((await invoice(s.id, { attempt: 2 })).made.payable, false, 'nor another invoice');
  await pay(owner, s.id, 'paid', 'cash');
  assert.deepEqual(reg(s.id).slice(0, 2), ['paid', 'cash']);
  assert.equal(row(i.id).status, 'seen', 'what the service says of it is as it was');
  // Should it come after all, an owner sees it under Payments to check.
  await i.says('paid');
  assert.deepEqual(reg(s.id).slice(0, 2), ['paid', 'cash']);
  assert.ok(row(i.id).flag_reason);
});

test('what does not fit is recorded and flagged: another amount, other satoshis, paid by hand first, a sign-up that is gone', { skip }, async () => {
  const { owner } = actors(), ev = makeEvent();
  const other = makeSignup(ev), a = await invoice(other.id);
  run(`update public.registrations set total_cents = 4000 where id = ${lit(other.id)}`);
  assert.deepEqual([(await a.says('paid')).flag, reg(other.id)[0], row(a.id).status], ['amount_mismatch', 'unpaid', 'paid']);
  assert.equal((await invoice(other.id, { attempt: 2 })).made.payable, false, 'an invoice for the old total is not offered');
  const sats = await invoice(makeSignup(ev).id);
  assert.equal((await sats.says('paid', { p_amount_sats: 19999 })).flag, 'amount_mismatch');

  const hand = makeSignup(ev), h = await invoice(hand.id), code = (await signup(hand.id)).pass_code;
  await pay(owner, hand.id, 'paid', 'bitcoin');
  assert.deepEqual([(await h.says('paid')).flag, entriesOf(code)], ['already_paid', ['payment bitcoin 2000 team']]);

  const gone = makeSignup(ev), g = await invoice(gone.id), goneCode = (await signup(gone.id)).pass_code;
  await supabaseStore().removeRegistration(owner, { registrationId: gone.id, reason: 'A test', expected: 'unpaid' });
  const r = await g.says('paid');
  assert.deepEqual([r.flag, r.info, entriesOf(goneCode)], ['signup_removed', null, ['payment bitcoin 2000 bitcoin']], 'the money is in the record');
  assert.deepEqual(auditOf(g.id), ['bitcoin_started', 'bitcoin_flagged']);
  // Sent back from the wallet and marked here, the record has it as gone; and once only.
  for (let n = 0; n < 2; n++) await rpc('admin_bitcoin_resolve', { p_actor: owner, p_invoice_id: g.id });
  await g.says('refunded');
  assert.deepEqual(entriesOf(goneCode), ['payment bitcoin 2000 bitcoin', 'refund bitcoin 2000 team']);
});

test('the service gives back the money of a sign-up that was removed: the record has it as gone', { skip }, async () => {
  const { owner } = actors(), ev = makeEvent(), s = makeSignup(ev), i = await invoice(s.id), code = (await signup(s.id)).pass_code;
  await i.says('paid');
  await supabaseStore().removeRegistration(owner, { registrationId: s.id, reason: 'A test', expected: 'paid' });
  assert.equal((await i.says('refunded')).outcome, 'refunded');
  await i.says('refunded');
  assert.deepEqual(entriesOf(code), ['payment bitcoin 2000 bitcoin', 'refund bitcoin 2000 bitcoin']);
});

test('dev pays only a test sign-up, and never writes in the record; Numbers counts it as a test', { skip }, async () => {
  const ev = makeEvent();
  const real = makeSignup(ev, { email: `r.${uid()}@a-real-domain.com` }), i = await invoice(real.id, { env: 'dev' });
  assert.deepEqual([(await i.says('paid')).outcome, reg(real.id)[0], row(i.id).flag_reason], ['test', 'unpaid', 'dev_real_signup']);
  const short = await invoice(real.id, { env: 'dev', attempt: 2 });
  assert.equal((await short.says('underpaid')).flag, 'dev_real_signup');
  assert.equal((await rpc('pay_start', { p_token: value(`select pay_token from public.registrations where id = ${lit(real.id)}`), p_environment: 'live' })).payable, true, 'and PayPal’s live order is untouched by it');
  const mine = makeSignup(ev), t = await invoice(mine.id, { env: 'dev' }), code = (await signup(mine.id, 'dev')).pass_code;
  assert.deepEqual([(await t.says('paid')).outcome, reg(mine.id)[0], entriesOf(code)], ['paid', 'paid', []]);
  const numbers = (await supabaseStore().numbersPayments()).events.find((e) => e.slug === ev.slug).rows;
  assert.deepEqual(numbers.map((r) => [r.kind, r.count, r.cents]), [['unpaid', 1, 2000], ['test', 1, 0]]);
});

test('paid too little: flagged at once, dealt with by itself when the rest comes, and by an owner when it does not', { skip }, async () => {
  const { owner, staff } = actors(), ev = makeEvent();
  const s = makeSignup(ev), i = await invoice(s.id);
  assert.deepEqual([(await i.says('underpaid')).outcome, row(i.id).missing_sats, row(i.id).flag_reason, reg(s.id)[0]], ['underpaid', '7500', 'underpaid', 'unpaid']);
  assert.equal((await i.says('underpaid')).changed, false);
  assert.equal((await i.says('underpaid', { p_missing_sats: 2500 })).changed, true, 'a part of the rest');
  assert.equal((await i.says('expired')).changed, false, 'money is in it: it does not run out');
  assert.equal((await i.says('seen')).changed, true, 'the rest is on its way');
  assert.equal((await i.says('paid')).outcome, 'paid');
  const done = row(i.id);
  assert.deepEqual([done.missing_sats, Boolean(done.flag_resolved_at), done.flag_resolved_by, reg(s.id)[0]], [null, true, null, 'paid']);

  const t = makeSignup(ev), j = await invoice(t.id);
  await j.says('underpaid');
  assert.equal((await invoice(t.id, { attempt: 2 })).made.payable, false, 'nothing is started beside it');
  await assert.rejects(rpc('admin_bitcoin_resolve', { p_actor: staff, p_invoice_id: j.id }), { message: 'owner_only' });
  assert.equal((await rpc('admin_bitcoin_resolve', { p_actor: owner, p_invoice_id: j.id })).changed, true);
  assert.equal((await rpc('admin_bitcoin_resolve', { p_actor: owner, p_invoice_id: j.id })).changed, false);
  assert.deepEqual([row(j.id).status, row(j.id).flag_resolved_by], ['closed', owner]);
  assert.equal((await j.says('underpaid')).changed, false, 'dealt with stays dealt with');
  assert.equal((await invoice(t.id, { attempt: 3 })).made.payable, true, 'and it can be paid again');
  assert.equal((await j.says('paid')).flag, 'amount_mismatch', 'the rest after the owner sent the part back');
});

test('paid after it ran out, or after it was closed: the money came, so it counts, and what took its place is closed', { skip }, async () => {
  const ev = makeEvent(), s = makeSignup(ev), i = await invoice(s.id);
  assert.equal((await i.says('expired')).outcome, 'expired');
  const next = await invoice(s.id, { attempt: 2 });
  assert.equal((await i.says('paid')).outcome, 'paid');
  assert.deepEqual([reg(s.id)[2], row(next.id).status], [i.service, 'closed']);
  assert.equal((await next.says('paid')).flag, 'already_paid');

  const t = makeSignup(ev), old = await invoice(t.id), o = await order(t.id);
  assert.equal(row(old.id).status, 'closed');
  assert.equal((await old.says('seen')).changed, true, 'on its way, for one that was closed');
  assert.deepEqual([row(old.id).status, orderStatus(o)], ['seen', 'voided']);

  // Two on their way: the second waits outside, and too little for it is still seen by an owner.
  const u = makeSignup(ev), first = await invoice(u.id), second = await invoice(u.id, { attempt: 2 });
  await second.says('seen');
  assert.equal((await first.says('seen')).changed, false);
  assert.equal((await first.says('underpaid')).flag, 'underpaid');
  assert.equal((await first.says('underpaid')).changed, false);
  assert.deepEqual([row(first.id).status, row(second.id).status], ['closed', 'seen']);
});

test('only an owner changes what the service marked paid; its refund by hand, and by the service, is in the record', { skip }, async () => {
  const { owner, staff } = actors(), ev = makeEvent();
  const s = makeSignup(ev), i = await invoice(s.id), code = (await signup(s.id)).pass_code;
  await i.says('paid');
  await assert.rejects(pay(staff, s.id, 'unpaid'), { message: 'payment_online' });
  await pay(owner, s.id, 'paid', 'bitcoin', 'A note');
  assert.equal(reg(s.id)[2], i.service, 'the note alone keeps what paid it');
  await pay(owner, s.id, 'refunded');
  assert.deepEqual(entriesOf(code), ['payment bitcoin 2000 bitcoin', 'refund bitcoin 2000 team']);
  assert.equal((await i.says('refunded')).changed, true);
  assert.deepEqual(entriesOf(code).length, 2, 'given back once');

  const t = makeSignup(ev), j = await invoice(t.id), other = (await signup(t.id)).pass_code;
  await j.says('paid');
  await j.says('refunded');
  assert.deepEqual([reg(t.id)[0], entriesOf(other)], ['refunded', ['payment bitcoin 2000 bitcoin', 'refund bitcoin 2000 bitcoin']]);

  const w = makeSignup(ev), k = await invoice(w.id);
  await k.says('paid');
  await pay(owner, w.id, 'paid', 'cash');
  assert.equal(reg(w.id)[2], '-', 'moved to cash: nothing online paid it');
});

test('a call the server should never make is refused', { skip }, async () => {
  const s = makeSignup(makeEvent());
  for (const args of [{ p_token: null, p_registration_id: null, p_environment: 'live' }, { p_token: 'x', p_registration_id: s.id, p_environment: 'live' }, { p_token: null, p_registration_id: s.id, p_environment: 'sandbox' }]) {
    await assert.rejects(rpc('bitcoin_signup', args), { message: 'invalid_pay_call' });
  }
  await assert.rejects(signup(randomUUID()), { message: 'pay_not_found' });
  await assert.rejects(rpc('admin_bitcoin_resolve', { p_actor: actors().owner, p_invoice_id: randomUUID() }), { message: 'bitcoin_not_found' });
  const i = await invoice(s.id);
  for (const over of [{ p_status: 'settled' }, { p_source: 'browser' }]) await assert.rejects(i.says('paid', over), { message: 'invalid_pay_call' });
  await assert.rejects(i.says('underpaid', { p_missing_sats: 0 }), { message: 'invalid_pay_call' });
});
