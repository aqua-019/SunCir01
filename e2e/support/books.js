// The payments record filled (step 49): two events of a test's own with sign-ups paid by every way of paying, one
// changed, one refunded, one refunded in part, one taken back, one removed since, two that still owe. The times are
// fixed, so a picture of the list is the same every day.
import { randomUUID } from 'node:crypto';
import { runSql, literal, entriesGoneSql } from '../../scripts/sql.mjs';
import { makeEvent, dropEvent, account } from './fixtures.js';

const FIRST = ['Ana', 'Theo', 'Rosa', 'Ben', 'Lena', 'Sean', 'Maya', 'Omar', 'Ivy', 'June', 'Noel', 'Priya', 'Cole'];
const LAST = ['Ruiz', 'Kerr', 'Delmar', 'Stone', 'Park', 'Mercer', 'Reyes', 'Bell', 'North', 'Alder', 'Frost', 'Nair', 'Webb'];
const WAYS = ['cash', 'card', 'paypal', 'venmo', 'cash', 'zelle', 'bitcoin', 'cash', 'card', 'other'];
const at = (day, minute) => new Date(Date.parse(`${day}T20:00:00Z`) + minute * 60_000).toISOString();

/** many: how many plainly paid sign-ups, beside the ones above. Answers { door, before, names }: the two events. */
export function makeBooks(u, { many = 6 } = {}) {
  const door = makeEvent(`${u}-d`, { name: 'Low Tide Circuit', event_date: '2029-12-15', kind: 'paid', fee_adult_cents: 4000, fee_youth_cents: 2000, capacity: 200 });
  const before = makeEvent(`${u}-b`, { name: 'Harvest Moon Circuit', event_date: '2026-10-17', kind: 'paid', fee_adult_cents: 3500, fee_youth_cents: 2000, capacity: 200 });
  const owner = `(select id from public.staff where email = ${literal(account('owner').email)})`;
  const regs = [], people = [], entries = [];
  let n = 0;
  /** names: who is on it; status, method: how it stands now; gone: removed since; moves: [kind, method, cents, when, more]. */
  function signUp(event, names, { status = 'paid', method = null, total = 4000, gone = false, online = false, moves = [] }) {
    const id = randomUUID(), code = `S49-${u}-${String(++n).padStart(4, '0')}`, ev = `(select id from public.events where slug = ${literal(event.slug)})`;
    if (!gone) {
      const paid = moves.filter((m) => m[0] === 'payment').at(-1);
      regs.push(`(${literal(id)}, ${literal(at('2026-10-01', n))}, ${ev}, ${literal(code)}, ${literal(`${u}-${n}@example.com`)}, ${literal(status)}, ${literal(method)}, ${paid ? literal(paid[3]) : 'null'}, ${total}, ${online ? literal(`CAP-${u}-${n}`) : 'null'}, ${literal(names[0])}, ${literal(at('2026-10-01', n))})`);
      names.forEach((name) => people.push(`(${literal(id)}, ${ev}, ${literal(name)}, 'adult')`));
    }
    let first = null;
    for (const [kind, how, cents, when, more = {}] of moves) {
      const e = randomUUID();
      if (kind === 'payment') first = e;
      const by = more.source ? 'null' : owner;
      entries.push(`(${literal(e)}, ${literal(when)}, ${literal(when)}, ${literal(kind)}, ${literal(how)}, ${cents}, ${gone ? 'null' : literal(id)}, ${ev}, ${literal(code)}, ${by}, ${literal(more.source || 'team')}, ${kind === 'payment' ? 'null' : literal(first)}, ${literal(more.note || null)})`);
    }
    return names[0];
  }
  const d = '2029-12-15', b = '2026-10-17', paypal = { source: 'paypal' };
  const names = {
    changed: signUp(door, ['Dina Vale', 'Hugo Vale'], { method: 'venmo', total: 8000, moves: [['payment', 'cash', 8000, at(d, 91)], ['correction', 'cash', 8000, at(d, 93)], ['payment', 'venmo', 8000, at(d, 93), { note: 'Sent from Hugo\'s phone' }]] }),
    refunded: signUp(door, ['Kit Lowell'], { status: 'refunded', method: 'cash', moves: [['payment', 'cash', 4000, at(d, 82)], ['refund', 'cash', 4000, at(d, 97), { note: 'Turned an ankle' }]] }),
    part: signUp(door, ['Noor Haddad', 'Sami Haddad'], { method: 'paypal', total: 8000, online: true, moves: [['payment', 'paypal', 8000, '2029-12-02T14:12:00Z', paypal], ['refund', 'paypal', 4000, at(d, 99), paypal]] }),
    undone: signUp(door, ['Piet Marsh'], { status: 'unpaid', moves: [['payment', 'card', 4000, at(d, 71)], ['correction', 'card', 4000, at(d, 72)]] }),
    owes: signUp(door, ['Wren Castillo', 'Milo Castillo'], { status: 'unpaid', total: 8000 }),
    gone: signUp(before, ['Gone Since'], { gone: true, total: 3500, moves: [['payment', 'zelle', 3500, at(b, 12)]] }),
  };
  for (let i = 0; i < many; i++) {
    const late = i % 3 !== 2, ev = late ? door : before, how = WAYS[i % WAYS.length], online = how === 'paypal', cents = late ? 4000 : 3500, two = i % 7 === 3;
    const who = [`${FIRST[i % 13]} ${LAST[(i * 5 + Math.floor(i / 13)) % 13]}`].concat(two ? [`${FIRST[(i + 4) % 13]} ${LAST[(i * 5 + Math.floor(i / 13)) % 13]}`] : []);
    const total = cents * who.length;
    signUp(ev, who, { method: how, total, online, moves: [['payment', how, total, at(late ? d : b, online ? -9000 - i * 97 : 66 - i), online ? paypal : {}]] });
  }
  runSql(`begin;
    insert into public.registrations (id, created_at, event_id, pass_code, contact_email, payment_status, payment_method, paid_at, total_cents, payment_ref, waiver_signed_name, waiver_signed_at) values ${regs.join(',\n')};
    insert into public.entrants (registration_id, event_id, full_name, division) values ${people.join(',\n')};
    insert into public.payment_entries (id, created_at, happened_at, kind, method, amount_cents, registration_id, event_id, pass_code, recorded_by, source, corrects, note) values ${entries.join(',\n')};
    commit;`);
  return { door, before, names };
}

/** The entries whose sign-up was removed go with their event's. */
export function dropBooks(u) {
  runSql(`begin; ${entriesGoneSql(`e.pass_code like ${literal(`S49-${u}-%`)}`)} commit;`);
  dropEvent(`wl-${u}-d`);
  dropEvent(`wl-${u}-b`);
}
