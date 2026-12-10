// The event screen's search, filters and sorting (public/admin/entrants.js), run in Node the way the browser runs it:
// a classic script that defines window.SCENTRANTS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/admin/entrants.js', import.meta.url), 'utf8');
const context = {};
vm.runInNewContext(source, context);
const E = context.SCENTRANTS;

const reg = (over) => ({
  id: 'r', pass_code: 'SC-7K4M-XR9W-H3AY', signed_up_at: '2026-12-01T14:00:00Z', contact_email: 'Ana.Ruiz@example.com',
  contact_phone: '(904) 555-0100', photo_permission: true, payment_status: 'unpaid', payment_method: null, total_cents: 4000,
  waiver_name: 'Ana Ruiz', people: [{ name: 'Ana Ruiz', checked_in_at: null }, { name: 'José Ruiz', checked_in_at: null }], ...over,
});

test('search: a name, in any case and without accents, anyone on the sign-up or the waiver name', () => {
  const r = reg();
  for (const q of ['ana', 'RUIZ', 'jose', 'José', 'ose ru', '  ana  ']) assert.equal(E.matches(r, q), true, q);
  assert.equal(E.matches(r, 'maria'), false);
  assert.equal(E.matches(r, ''), true, 'an empty search shows everyone');
});

test('search: an email address, and a phone number by its digits', () => {
  const r = reg();
  assert.equal(E.matches(r, 'ana.ruiz@'), true);
  assert.equal(E.matches(r, 'EXAMPLE.COM'), true);
  for (const q of ['904', '5550100', '555-0100', '(904) 555', '904 555 0100']) assert.equal(E.matches(r, q), true, q);
  assert.equal(E.matches(r, '777'), false);
  assert.equal(E.matches(reg({ contact_phone: null }), '904'), false);
});

test('search: a pass code with or without dashes, in any case, whole or by its last four or more characters', () => {
  const r = reg();
  for (const q of ['SC-7K4M-XR9W-H3AY', 'sc7k4mxr9wh3ay', '7k4m-xr9w-h3ay', 'H3AY', 'h3ay', 'w-h3ay', 'XR9WH3AY', 'xr9w h3ay']) {
    assert.equal(E.matches(r, q), true, q);
  }
  for (const q of ['3AY', '7K4M', 'XR9W', 'SC-7K4M', 'H3AX']) assert.equal(E.matches(r, q), false, `${q} is not the end of the code`);
});

test('filters: all, not checked in, unpaid, no photos; with the search', () => {
  const a = reg({ id: 'a' });
  const b = reg({ id: 'b', payment_status: 'paid', people: [{ name: 'Bo', checked_in_at: 'x' }] });
  const c = reg({ id: 'c', payment_status: 'free', photo_permission: false, people: [{ name: 'Cy', checked_in_at: 'x' }, { name: 'Di', checked_in_at: null }] });
  const ids = (list) => list.map((r) => r.id);
  assert.deepEqual(ids(E.filter([a, b, c], '', 'all')), ['a', 'b', 'c']);
  assert.deepEqual(ids(E.filter([a, b, c], '', 'not_in')), ['a', 'c']);
  assert.deepEqual(ids(E.filter([a, b, c], '', 'unpaid')), ['a']);
  assert.deepEqual(ids(E.filter([a, b, c], '', 'no_photos')), ['c']);
  assert.deepEqual(ids(E.filter([a, b, c], 'di', 'not_in')), ['c']);
  assert.equal(E.inCount(c), 1);
  assert.equal(E.allIn(b), true);
});

test('sorting: by any grid column, both ways, empty values last, ties in sign-up order', () => {
  const a = reg({ id: 'a', people: [{ name: 'zoe' }], total_cents: 2000, contact_phone: null, signed_up_at: '2026-12-01T10:00:00Z' });
  const b = reg({ id: 'b', people: [{ name: 'Ánna' }], total_cents: 4000, payment_status: 'paid', signed_up_at: '2026-12-02T10:00:00Z' });
  const c = reg({ id: 'c', people: [{ name: 'bea' }], total_cents: 2000, payment_status: 'free', signed_up_at: '2026-12-03T10:00:00Z' });
  const ids = (list) => list.map((r) => r.id).join('');
  assert.equal(ids(E.sort([a, b, c], 'names', 1)), 'bca');
  assert.equal(ids(E.sort([a, b, c], 'names', -1)), 'acb');
  assert.equal(ids(E.sort([a, b, c], 'total', 1)), 'acb', 'ties keep sign-up order');
  assert.equal(ids(E.sort([a, b, c], 'paid', 1)), 'abc');
  assert.equal(ids(E.sort([c, b, a], 'signed_up', -1)), 'cba');
  assert.equal(ids(E.sort([a, b, c], 'phone', 1)).slice(-1), 'a', 'no phone sorts last');
  for (const key of E.SORTS) assert.equal(E.sort([a, b, c], key, 1).length, 3, key);
});
