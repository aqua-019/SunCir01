// The numbers agree (step 49): 200 sign-ups on four events, their payments changed at random 1,000 times by every way a
// payment changes, and after each 50 the payments record, an event's totals, Numbers' "How people paid" and the CSV are
// added up beside a sum kept here, apart from the database. Each sign-up's entries must add up to its status, and what a
// removed one had paid must stay.
//
// The draw is another one on every run. A failure names it: SC_AGREE_SEED=<number> npm run test:db draws it again.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomInt } from 'node:crypto';
import { skip, rows, run, lit, uid, actors, makeEvent, cleanup } from './helpers.js';
import { recordOf, recordRows } from '../../lib/admin/record.js';
import { paymentsOf } from '../../lib/admin/numbers.js';

const { db } = skip ? {} : await import('../../lib/db.js');
const { supabaseStore } = skip ? {} : await import('../../lib/admin/store.js');

after(cleanup);

const SIGNUPS = 200, CHANGES = 1000, EVERY = 50;
const WAYS = ['cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other'];
// How often each change is drawn, beside the others.
const DRAW = { pay: 25, method: 16, undo: 10, comp: 4, refund: 10, note: 2, capture: 14, bitcoin: 8, part: 8, whole: 4, walkup: 4, remove: 3 };

async function rpc(name, args) {
  const r = await db().rpc(name, args);
  if (r.error) throw r.error;
  return r.data;
}

test('200 sign-ups, 1,000 changes at random: the record, the totals, Numbers and the CSV give the same sums, and each sign-up its status', { skip }, async (t) => {
  const seed = Number(process.env.SC_AGREE_SEED) || randomInt(1, 2 ** 31);
  let s = seed;
  const random = () => { s = (s + 0x6D2B79F5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32; };
  const one = (list) => list[Math.floor(random() * list.length)];
  const { owner, staff } = actors();
  const store = supabaseStore();
  const code = (n) => `SC-${uid().slice(0, 4).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}-${String(n).padStart(4, '0')}`;

  // The sign-ups, each with two PayPal orders and a Bitcoin invoice nobody has paid yet, as the pay page makes them.
  const events = [makeEvent({ capacity: 900 }), makeEvent({ capacity: 900 }), makeEvent({ capacity: 900 }), makeEvent({ capacity: 900 })];
  const signups = Array.from({ length: SIGNUPS }, (_, n) => ({
    id: randomUUID(), code: code(n), event: events[n % 4], total: one([1000, 2000, 3000, 4000]), status: 'unpaid', method: null, ref: null, net: 0, gone: false,
  }));
  const orders = signups.flatMap((r) => [1, 2].map((attempt) => ({ signup: r, attempt, order: `O${uid()}${uid()}`.toUpperCase(), capture: `C${uid()}${uid()}`.toUpperCase(), captured: false, back: 0 })));
  const invoices = signups.map((r) => ({ signup: r, id: randomUUID(), service: randomUUID(), paid: false }));
  run(`insert into public.registrations (id, event_id, pass_code, contact_email, waiver_signed_name, waiver_signed_at, total_cents)
         values ${signups.map((r) => `(${lit(r.id)}, ${lit(r.event.id)}, ${lit(r.code)}, 'agree@example.com', 'Test Signer', now(), ${r.total})`).join(', ')};
       insert into public.entrants (registration_id, event_id, full_name, division)
         values ${signups.map((r, n) => `(${lit(r.id)}, ${lit(r.event.id)}, 'Agree ${n}', 'adult')`).join(', ')};
       insert into public.payments (registration_id, event_id, pass_code, environment, attempt, order_id, amount_cents)
         values ${orders.map((o) => `(${lit(o.signup.id)}, ${lit(o.signup.event.id)}, ${lit(o.signup.code)}, 'live', ${o.attempt}, ${lit(o.order)}, ${o.signup.total})`).join(', ')};
       insert into public.bitcoin_invoices (id, registration_id, event_id, pass_code, environment, attempt, service_id, amount_cents, amount_sats, status, expires_at)
         values ${invoices.map((i) => `(${lit(i.id)}, ${lit(i.signup.id)}, ${lit(i.signup.event.id)}, ${lit(i.signup.code)}, 'live', 1, ${lit(i.service)}, ${i.signup.total}, ${i.signup.total * 10}, 'expired', now())`).join(', ')};`);

  // What each change should do to a sign-up here: net is the money of it that is kept.
  const set = async (who, r, status, method = null, note = null) => {
    const same = r.status === 'paid' && status === 'paid' && r.method === method;
    await store.setPayment(who, { registrationId: r.id, status, method, note });
    if (!same) r.net = status === 'paid' ? r.total : 0;
    if (!same && status !== 'refunded') r.ref = null;
    r.status = status;
    if (status !== 'refunded') r.method = method;
  };
  const here = (...status) => signups.filter((r) => !r.gone && status.includes(r.status));
  const change = {
    pay: async () => { const r = one(here('unpaid', 'comp', 'refunded')); if (r) await set(owner, r, 'paid', one(WAYS), random() < 0.2 ? 'A note' : null); return r; },
    method: async () => { const r = one(here('paid')); if (r) await set(owner, r, 'paid', one(WAYS)); return r; },
    undo: async () => { const r = one(here('paid', 'comp', 'refunded')); if (r) await set(owner, r, 'unpaid'); return r; },
    comp: async () => { const r = one(here('paid', 'unpaid', 'refunded')); if (r) await set(owner, r, 'comp'); return r; },
    refund: async () => { const r = one(here('paid')); if (r) await set(owner, r, 'refunded'); return r; },
    note: async () => { const r = one(here('paid')); if (r) await set(owner, r, 'paid', r.method, `Note ${uid()}`); return r; },
    capture: async () => {
      const o = one(orders.filter((x) => !x.captured));
      if (!o) return null;
      const r = o.signup, a = await rpc('pay_capture_record', { p_order_id: o.order, p_capture_id: o.capture, p_capture_status: 'COMPLETED', p_amount_cents: r.total,
        p_currency: 'USD', p_fee_cents: 88, p_captured_at: new Date(Date.now() - Math.floor(random() * 9e9)).toISOString(), p_environment: 'live', p_source: 'webhook' });
      o.captured = true;
      if (r.gone) { assert.equal(a.flag, 'signup_removed'); o.stands = true; r.net += r.total; } else if (a.outcome === 'paid') {
        assert.equal(r.status, 'unpaid');
        Object.assign(r, { status: 'paid', method: 'paypal', ref: o.capture, net: r.total });
      } else assert.equal(a.flag, 'already_paid');   // it waits for an owner, outside the record
      return r;
    },
    bitcoin: async () => {
      const i = one(invoices.filter((x) => !x.paid));
      if (!i) return null;
      const r = i.signup, a = await rpc('bitcoin_change', { p_service_id: i.service, p_invoice_id: i.id, p_environment: 'live', p_status: 'paid', p_amount_sats: r.total * 10,
        p_missing_sats: null, p_network: one(['lightning', 'onchain']), p_paid_at: new Date(Date.now() - Math.floor(random() * 9e9)).toISOString(), p_source: 'notice' });
      i.paid = true;
      if (r.gone) { assert.equal(a.flag, 'signup_removed'); r.net += r.total; } else if (a.outcome === 'paid') {
        assert.equal(r.status, 'unpaid');
        Object.assign(r, { status: 'paid', method: 'bitcoin', ref: i.service, net: r.total });
      } else assert.equal(a.flag, 'already_paid');
      return r;
    },
    part: () => paypalBack(false),
    whole: () => paypalBack(true),
    walkup: async () => {
      const r = { event: one(events), code: code(signups.length), total: 2000, ref: null, gone: false }, method = random() < 0.7 ? one(WAYS) : null;
      const a = await rpc('admin_add_walk_up', { p_actor: staff, p_request_id: randomUUID(), p_event_slug: r.event.slug, p_entrants: [{ full_name: 'Door Payer', division: 'adult' }],
        p_contact_email: `agree.${uid()}@example.com`, p_contact_phone: null, p_news_opt_in: false, p_waiver_signed_name: 'Door Payer', p_guardian_confirmed: false, p_photo_permission: true,
        p_pass_code: r.code, p_total_cents: r.total, p_payment_status: 'unpaid', p_answers: [], p_form_version: null, p_waiver: null, p_paid_method: method, p_check_in: true });
      signups.push(Object.assign(r, { id: a.registration_id, status: method ? 'paid' : 'unpaid', method, net: method ? r.total : 0 }));
      return r;
    },
    remove: async () => {
      const r = one(here('paid', 'unpaid', 'comp', 'refunded'));
      if (!r) return null;
      await store.removeRegistration(owner, { registrationId: r.id, reason: 'A test', expected: r.status });
      r.gone = true;
      const o = orders.find((x) => x.capture === r.ref);   // its PayPal payment still counts, and can still go back
      if (o && r.status === 'paid') o.stands = true;
      return r;
    },
  };
  async function paypalBack(whole) {
    const o = one(orders.filter((x) => x.captured && x.back < x.signup.total));
    if (!o) return null;
    const r = o.signup, left = r.total - o.back, cents = whole ? left : Math.max(1, Math.floor(left * random()));
    o.back += cents;
    await rpc('pay_refund_record', { p_capture_id: o.capture, p_refund_cents: cents, p_total_refunded_cents: o.back, p_currency: 'USD', p_environment: 'live' });
    if (r.gone ? o.stands : r.status === 'paid' && r.ref === o.capture) {
      r.net -= cents;
      if (!r.gone && o.back === r.total) r.status = 'refunded';
    }
    return r;
  }

  const sum = (list, of) => list.reduce((a, x) => a + of(x), 0);
  const cents = (dollars) => Math.round(Number(dollars || 0) * 100);
  const KEPT = ['at_checkin', 'online', 'part_refunded', 'removed'];
  async function agree(when) {
    const says = (what) => `${what}, ${when} (SC_AGREE_SEED=${seed})`;
    const nets = Object.fromEntries(rows(`select pass_code, sum(case kind when 'payment' then amount_cents else -amount_cents end) from public.payment_entries
      where event_id = any (${lit(`{${events.map((e) => e.id).join(',')}}`)}::uuid[]) group by 1`).map(([k, n]) => [k, Number(n)]));
    const now = Object.fromEntries(rows(`select pass_code, payment_status || ' ' || coalesce(payment_method, '-') from public.registrations
      where event_id = any (${lit(`{${events.map((e) => e.id).join(',')}}`)}::uuid[])`));
    for (const r of signups) {
      assert.equal(nets[r.code] || 0, r.net, says(`a ${r.gone ? 'removed' : r.status} sign-up's entries`));
      assert.equal(now[r.code], r.gone ? undefined : `${r.status} ${r.method || '-'}`, says('how a sign-up stands'));
    }
    const numbers = paymentsOf(await store.numbersPayments());
    for (const e of [...events, null]) {
      const d = recordOf(await store.paymentEntries({ event: e?.slug, limit: null }), Infinity), mine = signups.filter((r) => r.event === e);
      const n = e ? numbers.events.find((x) => x.slug === e.slug)?.rows || [] : numbers.all;
      if (e) assert.equal(d.total_cents, sum(mine, (r) => r.net), says('the record and the sum kept here'));
      assert.equal(d.entries.length, d.count, says('every entry is in the list'));
      assert.equal(sum(d.parts, (p) => p.cents), d.total_cents, says('the parts by method and the total'));
      assert.equal(sum(n.filter((x) => KEPT.includes(x.kind)), (x) => x.cents), d.total_cents, says(`Numbers and the record, ${e ? 'one event' : 'all of them'}`));
      const [head, ...lines] = recordRows(d.entries), inn = head.indexOf('In (USD)'), out = head.indexOf('Out (USD)');
      assert.equal(sum(lines, (l) => cents(l[inn]) - cents(l[out])), d.total_cents, says('the CSV and the record'));
      if (!e) continue;
      const totals = await rpc('admin_event_totals', { p_event_id: e.id }), owed = sum(mine.filter((r) => !r.gone && r.status === 'unpaid'), (r) => r.total);
      assert.equal(totals.owed_cents, owed, says('what is owed'));
      assert.equal(sum(n.filter((x) => x.kind === 'unpaid'), (x) => x.cents), owed, says('what is owed, in Numbers'));
    }
  }

  await agree('before any change');
  const made = {}, draw = Object.entries(DRAW).flatMap(([k, n]) => Array(n).fill(k));
  for (let n = 0; n < CHANGES;) {
    const what = one(draw);
    if (!await change[what]()) continue;   // nobody it could happen to: drawn again
    made[what] = (made[what] || 0) + 1;
    if (++n % EVERY === 0) await agree(`after ${n} changes`);
  }
  assert.deepEqual(Object.keys(made).sort(), Object.keys(DRAW).sort(), `every kind of change was drawn (SC_AGREE_SEED=${seed})`);
  t.diagnostic(`seed ${seed}: ${Object.entries(made).map(([k, n]) => `${k} ${n}`).join(', ')}; ${signups.length} sign-ups, ${signups.filter((r) => r.gone).length} removed, $${sum(signups, (r) => r.net) / 100} kept`);
});
