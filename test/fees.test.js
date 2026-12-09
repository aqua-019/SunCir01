import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceSignup } from '../lib/fees.js';

const dec19 = { kind: 'paid', fee_adult_cents: 2000, fee_youth_cents: 1000 };
const free = { kind: 'free', fee_adult_cents: 0, fee_youth_cents: 0 };
const hosted = { kind: 'hosted', fee_adult_cents: 0, fee_youth_cents: 0 };
const A = { division: 'adult' };
const Y = { division: 'youth' };

test('a paid event charges each entrant their division fee', () => {
  assert.deepEqual(priceSignup(dec19, [A, Y, Y]), {
    people: 3,
    adults: 1,
    youth: 2,
    adult_cents: 2000,
    youth_cents: 2000,
    total_cents: 4000,
    payment_status: 'unpaid',
  });
  assert.equal(priceSignup(dec19, [A]).total_cents, 2000);
  assert.equal(priceSignup(dec19, [A, A, A, A, A, A, A, A]).total_cents, 16000);
});

test('odd cents stay exact', () => {
  const r = priceSignup({ kind: 'paid', fee_adult_cents: 1250, fee_youth_cents: 333 }, [A, Y, Y, Y]);
  assert.equal(r.total_cents, 1250 + 999);
});

test('free and hosted events save as free with nothing to pay', () => {
  for (const ev of [free, hosted]) {
    const r = priceSignup(ev, [A, Y]);
    assert.equal(r.total_cents, 0);
    assert.equal(r.payment_status, 'free');
  }
});

test('fees on a free or hosted row are not charged', () => {
  assert.equal(priceSignup({ kind: 'hosted', fee_adult_cents: 2000, fee_youth_cents: 1000 }, [A]).total_cents, 0);
  assert.equal(priceSignup({ kind: 'free', fee_adult_cents: 2000, fee_youth_cents: 1000 }, [A]).total_cents, 0);
});

test('a paid event that comes to $0 for this party saves as free', () => {
  const r = priceSignup({ kind: 'paid', fee_adult_cents: 2000, fee_youth_cents: 0 }, [Y, Y]);
  assert.equal(r.total_cents, 0);
  assert.equal(r.payment_status, 'free');
});

test('the browser cannot set the price: only the event row and the divisions count', () => {
  const r = priceSignup(dec19, [{ division: 'adult', total_cents: 1 }]);
  assert.equal(r.total_cents, 2000);
});

test('bad input throws instead of guessing', () => {
  assert.throws(() => priceSignup({ kind: 'donation', fee_adult_cents: 0, fee_youth_cents: 0 }, [A]), TypeError);
  assert.throws(() => priceSignup(null, [A]), TypeError);
  assert.throws(() => priceSignup(dec19, []), TypeError);
  assert.throws(() => priceSignup(dec19, [{ division: 'child' }]), TypeError);
  assert.throws(() => priceSignup({ kind: 'paid', fee_adult_cents: 20.5, fee_youth_cents: 0 }, [A]), TypeError);
  assert.throws(() => priceSignup({ kind: 'paid', fee_adult_cents: -1, fee_youth_cents: 0 }, [A]), TypeError);
  assert.throws(() => priceSignup({ kind: 'paid', fee_adult_cents: '2000', fee_youth_cents: 0 }, [A]), TypeError);
  assert.throws(() => priceSignup({ kind: 'paid', fee_adult_cents: 2 ** 31, fee_youth_cents: 0 }, [A]), RangeError);
});
