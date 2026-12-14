// What a sign-up costs, worked out from the event row. Pure: no I/O.
//
// The rule, which register_signup_v2 (supabase/migrations/0011_forms.sql, as 0002 and 0008 wrote it) checks again under the row lock:
//   * a paid event charges each entrant their division's fee
//   * free and hosted events charge nothing (a hosted event's host pays the team, not the guests)
//   * a sign-up that comes to $0 is saved as 'free', anything more as 'unpaid' until it is paid at check-in
// All money is integer cents. A total from the browser is never read.

export const KINDS = Object.freeze(['free', 'paid', 'hosted']);
const MAX_INT4 = 2147483647; // registrations.total_cents is a Postgres integer

function cents(v, what) {
  if (!Number.isSafeInteger(v) || v < 0) throw new TypeError(`${what} must be a whole number of cents, 0 or more`);
  return v;
}

export function priceSignup(event, people) {
  if (!event || !KINDS.includes(event.kind)) throw new TypeError('event.kind must be free, paid or hosted');
  if (!Array.isArray(people) || people.length === 0) throw new TypeError('people must be a non-empty array');
  const feeAdult = cents(event.fee_adult_cents, 'fee_adult_cents');
  const feeYouth = cents(event.fee_youth_cents, 'fee_youth_cents');

  let adults = 0;
  let youth = 0;
  for (const p of people) {
    if (p.division === 'adult') adults++;
    else if (p.division === 'youth') youth++;
    else throw new TypeError('every division must be adult or youth');
  }

  const charged = event.kind === 'paid';
  const adultCents = charged ? adults * feeAdult : 0;
  const youthCents = charged ? youth * feeYouth : 0;
  const totalCents = adultCents + youthCents;
  if (totalCents > MAX_INT4) throw new RangeError('total is too large to save');

  return {
    people: people.length,
    adults,
    youth,
    adult_cents: adultCents,
    youth_cents: youthCents,
    total_cents: totalCents,
    payment_status: totalCents === 0 ? 'free' : 'unpaid',
  };
}
