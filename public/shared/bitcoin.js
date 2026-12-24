// Bitcoin's numbers and texts (step 51), for the server, the pay page and the portal. One of the shared modules
// (docs/folders.md): it imports nothing, and its last line sets window.SCBTC in a browser and nothing in Node. Written for
// every browser that runs modules: no ?. or ??, no object spread.
//
// Whole numbers only: cents and satoshis in, cents and satoshis out. A division is taken from the number that divides
// evenly, so no fraction of a cent or of a satoshi is ever made. A number that is not whole, or too large to be exact, throws.

const SATS_IN_BTC = 100000000;

function whole(n) {
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) throw new RangeError('a whole number is needed');
  return n;
}
// a * b / c, rounded down, or up when asked.
function share(a, b, c, up) {
  const top = whole(whole(a) * whole(b));
  if (whole(c) === 0) throw new RangeError('nothing to divide by');
  const over = top % c;
  return (top - over) / c + (up && over ? 1 : 0);
}

/** Cents as satoshis, at so many cents a bitcoin: rounded up, so the price is never short. */
export function satsFor(cents, rateCents) { return share(cents, SATS_IN_BTC, rateCents, true); }
/** Satoshis as cents, at the price an invoice was made for (its cents and its satoshis). */
export function centsFor(sats, of) { return share(sats, of.cents, of.sats, false); }
/** The price of a bitcoin in whole dollars, from an invoice's cents and satoshis. */
export function rateOf(cents, sats) { return share(cents, SATS_IN_BTC / 100, sats, false); }

/** 40000 -> "40,000" */
export function grouped(n) { return String(whole(n)).replace(/\B(?=(\d{3})+$)/g, ','); }
/** 40000 -> "0.00040000" */
export function btc(sats) {
  const s = String(whole(sats)).padStart(9, '0');
  return s.slice(0, -8) + '.' + s.slice(-8);
}
/** 4000 -> "$40", 4050 -> "$40.50" */
export function dollars(cents) {
  const over = whole(cents) % 100;
  return '$' + grouped((cents - over) / 100) + (over ? '.' + String(over).padStart(2, '0') : '');
}
/** An address or an invoice in groups of four, as people compare them. */
export function fours(text) { return String(text).match(/.{1,4}/g) || []; }

if (typeof window !== 'undefined') window.SCBTC = { satsFor, centsFor, rateOf, grouped, btc, dollars, fours };
