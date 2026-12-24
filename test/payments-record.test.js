// The payments record in the portal (step 49), with no database: the filters read from an address, the shapes, the words
// of each entry (SCDOM.entryWords, run in Node), the CSV, and the three routes end to end against an in-memory store
// (owners only, 503 payments_not_ready before 0020, the audit row before the file). What writes the record is in
// test/db/payments.test.js; that everything adds up, in test/db/payments-agree.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { handleAdmin } from '../lib/admin/router.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import {
  readRecordQuery, readEntryId, entryOf, recordOf, receiptOf, unpaidOf, recordRows, recordCsv, recordFileName, RECORD_COLUMNS, RECORD_PAGE,
} from '../lib/admin/record.js';
import * as rules from '../public/shared/rules.js';

const SITE = 'https://suncirc-git-step-49.vercel.app';
const NOW = Date.parse('2026-12-20T14:00:00Z');
const EVENT = { slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19' };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const params = (s) => new URLSearchParams(s);

/** An entry as payment_entry_json() answers it. The event day is December 19; 20:38Z is 3:38 PM in New York. */
const row = (over = {}) => ({
  id: id(1), kind: 'payment', method: 'cash', amount_cents: 2000, happened_at: '2026-12-19T20:38:00.123456+00:00', source: 'team', by: 'Dana',
  note: null, corrects: null, of_cents: null, pass_code: 'SC-AAAA-BBBB-CCCC', registration_id: id(9), paypal: false, refunded_cents: 0, corrected_cents: 0,
  name: 'Ana Ruiz', people: 2, event: EVENT, ...over,
});

// ---------------------------------------------------------------- the filters

test('the filters: each alone and together, nothing for all of it, and anything else refused rather than ignored', () => {
  assert.deepEqual(readRecordQuery(params('')).value, { method: null, event: null, when: null, before: null });
  assert.deepEqual(readRecordQuery(params(`method=cash&event=dec19&when=month&before=${id(7)}`)).value, { method: 'cash', event: 'dec19', when: 'month', before: id(7) });
  for (const m of ['cash', 'card', 'paypal', 'venmo', 'zelle', 'bitcoin', 'other']) assert.equal(readRecordQuery(params(`method=${m}`)).value.method, m);
  for (const [bad, field] of [['method=cheque', 'method'], ['method=Cash', 'method'], ['event=Dec%2019', 'event'], ['event=../x', 'event'], ['when=week', 'when'], ['before=1', 'before']]) {
    const r = readRecordQuery(params(bad));
    assert.equal(r.ok, false, bad);
    assert.deepEqual([r.error.status, r.error.field], [400, field]);
  }
  assert.equal(readEntryId(params(`id=${id(3).toUpperCase()}`)).value, id(3));
  assert.equal(readEntryId(params('id=3')).ok, false);
  assert.equal(readEntryId(params('')).ok, false);
});

test('a page: 50 entries, and next is the last one shown only when there are more', () => {
  const list = (n) => Array.from({ length: n }, (_, i) => row({ id: id(i + 1) }));
  const full = recordOf({ entries: list(RECORD_PAGE + 1), total_cents: 4000, count: 51, parts: [{ method: 'cash', cents: 4000, count: 51 }], events: [EVENT], this_event: EVENT }, RECORD_PAGE);
  assert.equal(full.entries.length, 50);
  assert.equal(full.next, id(50));
  assert.deepEqual([full.total_cents, full.count, full.this_event.slug], [4000, 51, 'dec19']);
  assert.equal(recordOf({ entries: list(RECORD_PAGE) }, RECORD_PAGE).next, null);
  assert.deepEqual(recordOf(null, RECORD_PAGE), { this_event: null, events: [], total_cents: 0, count: 0, parts: [], entries: [], next: null });
});

test('the shapes: nobody’s address or phone, whatever the database answers, and a removed sign-up has no name', () => {
  const more = { contact_email: 'ana@mail.net', contact_phone: '+18135550100', recorded_by: id(4) };
  const text = JSON.stringify([entryOf(row(more)), receiptOf({ pass_code: 'SC', event: EVENT, registration: { id: id(9), payment_status: 'paid', total_cents: 2000, names: ['Ana Ruiz'], ...more }, entries: [row(more)] }),
    unpaidOf([{ registration_id: id(9), pass_code: 'SC-AAAA-BBBB-CCCC', total_cents: 2000, names: ['Ana Ruiz'], event: EVENT, ...more }])]);
  assert.ok(!/ana@mail|8135550100|recorded_by|contact_/.test(text));
  const gone = entryOf(row({ registration_id: null, name: null, people: 0 }));
  assert.deepEqual([gone.registration_id, gone.name, gone.people], [null, null, 0]);
  assert.equal(receiptOf({ entries: [row()], registration: null }).registration, null);
  assert.deepEqual(unpaidOf([{ registration_id: id(9), pass_code: 'SC-AAAA-BBBB-CCCC', total_cents: 2000, names: ['Ana Ruiz', 'Leo Ruiz'], event: EVENT }])[0].people, [{ name: 'Ana Ruiz' }, { name: 'Leo Ruiz' }]);
});

// ---------------------------------------------------------------- the words

const words = (() => {
  const window = { SCRULES: rules };
  class At extends Date { constructor(...a) { super(...(a.length ? a : [NOW])); } }   // the browser's clock, on December 20, 2026
  vm.runInNewContext(readFileSync(new URL('../public/admin/dom.js', import.meta.url), 'utf8'), { window, document: {}, Intl, Date: At }, { filename: 'dom.js' });
  return (over) => window.SCDOM.entryWords(entryOf(row(over))).replace(/ /g, ' ');
})();

test('the words of each entry: what moved, who did it and when', () => {
  const later = '2026-12-20T14:12:00+00:00';
  // by hand: on the event's own day, in New York, at the door; any other day, recorded
  assert.equal(words(), 'Taken at the door by Dana, 3:38 PM');
  assert.equal(words({ happened_at: '2026-12-20T04:30:00+00:00' }), 'Taken at the door by Dana, 11:30 PM');
  assert.equal(words({ happened_at: '2026-12-03T20:38:00+00:00' }), 'Recorded by Dana, Dec 3, 3:38 PM');
  assert.equal(words({ event: null }), 'Recorded by Dana, Dec 19, 3:38 PM');
  // PayPal, and Bitcoin from step 51; a payment marked PayPal by hand is the team's
  assert.equal(words({ method: 'paypal', source: 'paypal', by: null, paypal: true }), 'Paid online with PayPal, Dec 19, 3:38 PM');
  assert.equal(words({ method: 'paypal', by: 'Dana' }), 'Taken at the door by Dana, 3:38 PM');
  assert.equal(words({ method: 'bitcoin', source: 'bitcoin', by: null }), 'Paid in bitcoin, Dec 19, 3:38 PM');
  // what went back
  const back = { corrects: id(2), of_cents: 2000, happened_at: later };
  assert.equal(words({ ...back, kind: 'refund' }), 'Refunded by Dana, Dec 20, 9:12 AM');
  assert.equal(words({ ...back, kind: 'refund', method: 'paypal', source: 'paypal', by: null, paypal: true }), 'Refunded in PayPal, Dec 20, 9:12 AM');
  assert.equal(words({ ...back, kind: 'refund', method: 'paypal', source: 'paypal', by: null, paypal: true, amount_cents: 500 }), 'Refunded in part in PayPal, Dec 20, 9:12 AM');
  assert.equal(words({ ...back, kind: 'correction' }), 'Undone by Dana, Dec 20, 9:12 AM');
  // a year that is not this one is said
  assert.equal(words({ happened_at: '2025-05-03T19:38:00+00:00' }), 'Recorded by Dana, May 3, 2025, 3:38 PM');
  // the rows the migration made: the same words, with the person when one is known
  assert.equal(words({ source: 'start', happened_at: '2026-10-03T19:38:00+00:00' }), 'Recorded by Dana, Oct 3, 3:38 PM');
  assert.equal(words({ source: 'start', by: null, happened_at: '2026-10-03T19:38:00+00:00' }), 'Recorded, Oct 3, 3:38 PM');
  assert.equal(words({ source: 'start', by: null, method: 'paypal', paypal: true, happened_at: '2026-10-03T19:38:00+00:00' }), 'Paid online with PayPal, Oct 3, 3:38 PM');
  assert.equal(words({ ...back, source: 'start', kind: 'refund', by: null }), 'Refunded, Dec 20, 9:12 AM');
});

// ---------------------------------------------------------------- the CSV

test('the CSV: what came in and what went out in columns of their own that add up to the total; the entrants’ rules for cells and times', () => {
  const list = [
    row({ kind: 'refund', corrects: id(2), of_cents: 2000, happened_at: '2026-12-20T14:12:00Z', note: '=HYPERLINK("x")' }),
    row({ method: 'paypal', source: 'paypal', by: null, paypal: true, amount_cents: 4550, name: 'Lee, Sam', registration_id: id(8) }),
    row({ name: null, registration_id: null, event: null, note: 'Two "tens"' }),
  ].map(entryOf);
  const rows = recordRows(list);
  assert.deepEqual(rows[0], [...RECORD_COLUMNS]);
  assert.deepEqual(rows[1], ['2026-12-20 09:12', 'Refund', 'Cash', '', '20.00', 'December Circuit', '2026-12-19', 'SC-AAAA-BBBB-CCCC', 'Ana Ruiz', 'Dana', '=HYPERLINK("x")']);
  assert.deepEqual(rows[2].slice(1, 5), ['Payment', 'PayPal', '45.50', '']);
  assert.equal(rows[2][9], 'PayPal');
  assert.deepEqual(rows[3].slice(5, 9), ['', '', 'SC-AAAA-BBBB-CCCC', '']);
  const sum = (c) => rows.slice(1).reduce((a, r) => a + Math.round(Number(r[c] || 0) * 100), 0);
  assert.equal(sum(3) - sum(4), 4550 + 2000 - 2000);
  const csv = recordCsv(list);
  assert.ok(csv.startsWith('﻿When (New York),What,How,In (USD),Out (USD),'));
  assert.ok(csv.includes('"\'=HYPERLINK(""x"")"') && csv.includes('"Lee, Sam"') && csv.includes('"Two ""tens"""'));
  assert.ok(!/(^|,)-/m.test(csv), 'no cell starts with a minus: the formula guard would make words of it');
  assert.equal(csv.split('\r\n').length, 5);
});

test('the file’s name says what was chosen and the day it was made', () => {
  const at = new Date('2026-12-20T03:00:00Z'); // still the 19th in New York
  assert.equal(recordFileName({ method: null, event: null, when: null }, at), 'sunset-circuit-payments-2026-12-19.csv');
  assert.equal(recordFileName({ method: 'cash', event: 'dec19', when: 'month' }, at), 'sunset-circuit-payments-cash-dec19-this-month-2026-12-19.csv');
});

// ---------------------------------------------------------------- the routes

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function world({ ready = true } = {}) {
  const users = new Map(), staff = [], tokens = {}, calls = [], auditRows = [], lines = [];
  const missing = () => { throw Object.assign(new Error('Could not find the function'), { code: 'PGRST202' }); };
  for (const [n, role] of ['owner', 'staff'].entries()) {
    users.set(id(100 + n), { id: id(100 + n), email: `${role}@example.com` });
    staff.push({ id: `s-${role}`, user_id: id(100 + n), email: `${role}@example.com`, display_name: role, role, active: true, must_change_password: false, last_seen_at: new Date(NOW).toISOString() });
    tokens[role] = `h.${b64({ sub: id(100 + n), sid: 's', exp: Math.floor(NOW / 1000) + 3600 })}.sig`;
  }
  const store = {
    staffByUserId: async (u) => staff.find((s) => s.user_id === u) || null,
    seen: async () => {},
    audit: async (staffId, action, targetType, targetId, details) => { calls.push('audit'); auditRows.push({ staffId, action, targetType, targetId, details }); },
    paymentEntries: async (q) => { calls.push(`entries ${JSON.stringify(q)}`); if (!ready) missing(); return { this_event: EVENT, events: [EVENT], total_cents: 2000, count: 1, parts: [{ method: 'cash', cents: 2000, count: 1 }], entries: [row()] }; },
    paymentReceipt: async (e) => { calls.push(`receipt ${e}`); if (!ready) missing(); return e === id(1) ? { pass_code: 'SC-AAAA-BBBB-CCCC', event: EVENT, registration: null, entries: [row()] } : null; },
    unpaidSignups: async (n) => { calls.push(`unpaid ${n}`); if (!ready) missing(); return [{ registration_id: id(9), pass_code: 'SC-AAAA-BBBB-CCCC', total_cents: 2000, names: ['Ana Ruiz'], event: EVENT }]; },
  };
  const auth = {
    config: () => ({ url: 'https://example.supabase.co', key: 'pk', missing: [] }),
    getUser: async (t) => { const u = users.get(readClaims(t)?.sub); return u ? { ok: true, user: u } : { ok: false, error: { kind: 'rejected', code: 'bad_jwt', status: 403 } }; },
    refresh: async () => ({ ok: false, error: { kind: 'rejected', code: 'refresh_token_not_found', status: 400 } }),
  };
  const say = (...a) => lines.push(a.map(String).join(' '));
  const deps = { auth, store, env: {}, log: { info: say, warn: say, error: say }, limit: async () => ({ ok: true }), limitFor: async () => ({ ok: true }), now: () => NOW };
  async function call(route, as = 'owner') {
    const [name, query] = route.split('?');
    const res = await handleAdmin(new Request(`${SITE}/api/admin?route=${name}${query ? `&${query}` : ''}`, { headers: { cookie: `${ACCESS_COOKIE}=${encodeURIComponent(tokens[as])}` } }), deps);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, data: (res.headers.get('content-type') || '').startsWith('application/json') ? JSON.parse(text) : null };
  }
  return { call, calls, auditRows, lines };
}
const ROUTES = ['payments', 'payments?unpaid=1', `payments/entry?id=${id(1)}`, 'payments/export', 'payments/guide?name=paypal'];

test('GET payments, its receipt and its CSV: owners only, and the database is not even asked for anybody else', async () => {
  const w = world();
  for (const r of ROUTES) assert.equal((await w.call(r, 'staff')).status, 403, r);
  assert.deepEqual(w.calls, []);
  const list = await w.call('payments?method=cash&when=year');
  assert.equal(list.status, 200);
  assert.deepEqual([list.data.total_cents, list.data.entries[0].name, list.data.next], [2000, 'Ana Ruiz', null]);
  assert.deepEqual(w.calls, [`entries ${JSON.stringify({ method: 'cash', event: null, when: 'year', before: null, limit: 51 })}`]);
  assert.equal((await w.call('payments?unpaid=1')).data.unpaid[0].total_cents, 2000);
  assert.equal((await w.call(`payments/entry?id=${id(1)}`)).data.entries.length, 1);
  assert.equal((await w.call(`payments/entry?id=${id(2)}`)).status, 404);
  assert.equal((await w.call('payments/entry?id=nope')).status, 400);
  assert.equal((await w.call('payments?method=cheque')).status, 400);
  assert.deepEqual(w.auditRows, [], 'looking writes nothing');
});

test('GET payments/export: the audit row first, with codes and counts only, then every entry of what is shown', async () => {
  const w = world();
  const r = await w.call('payments/export?method=cash&event=dec19');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/csv/);
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename="sunset-circuit-payments-cash-dec19-2026-12-20.csv"');
  assert.deepEqual(w.calls, [`entries ${JSON.stringify({ method: 'cash', event: 'dec19', when: null, before: null, limit: null })}`, 'audit']);
  assert.deepEqual(w.auditRows, [{ staffId: 's-owner', action: 'payments_export', targetType: null, targetId: null, details: { event: 'dec19', method: 'cash', rows: 1, total_cents: 2000 } }]);
  assert.ok(r.text.includes('Ana Ruiz') && !w.lines.join('\n').includes('Ana'));
});

test('before 0020 is applied each of the three answers 503 payments_not_ready, and nothing is written', async () => {
  const w = world({ ready: false });
  for (const r of ROUTES.filter((x) => !x.startsWith('payments/guide'))) {
    const a = await w.call(r);
    assert.deepEqual([a.status, a.data.error.code], [503, 'payments_not_ready'], r);
  }
  assert.equal((await w.call('payments/guide?name=paypal')).data.title, 'Turning PayPal on', 'a guide needs no table');
  assert.equal((await w.call('payments/guide?name=nope')).status, 404);
  assert.deepEqual(w.auditRows, []);
});
