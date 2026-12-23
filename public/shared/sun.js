// When the sun sets (step 48): a date and a place in, the time of the sunset in New York out. One of the shared modules
// (docs/folders.md): it imports nothing, and its last line sets window.SCSUN in a browser and nothing in Node. Written
// for every browser that runs modules: no ?. or ??, no object spread.
//
// Pure: no page and no clock. The formula is the one NOAA publishes for its solar calculator (Meeus, Astronomical
// Algorithms): the sun's place in the sky, the equation of time, and the moment the sun's upper edge meets a flat
// horizon, 90.833 degrees from straight up (the air bends its light by 34 minutes of arc, and the sun is 16 across its
// half). It is the same sunset the U.S. Naval Observatory's tables print, to the minute.
//
// An event's own sunset time always comes first: sunsetOf(event) answers it, and works one out only when there is none.

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const EDGE = 90.833;

/** The places known, the first standing in for any other city. */
export const PLACES = Object.freeze([
  Object.freeze({ name: 'Jacksonville Beach', city: /^\s*(jacksonville|jax)\s+beach\b/i, lat: 30.2947, lon: -81.3931 }),
  Object.freeze({ name: 'Tampa', city: /^\s*tampa\b/i, lat: 27.9506, lon: -82.4572 }),
]);

/** The place for an event's city: { name, lat, lon, known }. known is false when the first stands in for it. */
export function placeOf(city) {
  const found = PLACES.filter((p) => p.city.test(String(city || '')))[0];
  const p = found || PLACES[0];
  return { name: p.name, lat: p.lat, lon: p.lon, known: !!found };
}

/** "19:52" or "19:52:00" as minutes after midnight, or null. */
export function minutesOf(time) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)(?::\d{2})?$/.exec(String(time || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const pad = (v) => (v < 10 ? '0' : '') + v;

// A YYYY-MM-DD day that is in the calendar, as { y, m, d, ms }, or null.
function dayOf(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const back = new Date(ms).toISOString().slice(0, 10);
  return back === m[0] ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), ms } : null;
}

// The day of the nth Sunday of a month.
const sunday = (y, month, n) => 1 + (7 - new Date(Date.UTC(y, month - 1, 1)).getUTCDay()) % 7 + 7 * (n - 1);

// Hours New York is behind UTC in the evening of a day: 4 from the second Sunday of March to the first of November.
function behind(day) {
  const at = day.m * 100 + day.d;
  return at >= 300 + sunday(day.y, 3, 2) && at < 1100 + sunday(day.y, 11, 1) ? 4 : 5;
}

// The sun's declination (radians) and the equation of time (minutes) at t, in centuries from the start of 2000.
function sunAt(t) {
  const long = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const anomaly = (357.52911 + t * (35999.05029 - 0.0001537 * t)) * RAD;
  const ecc = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const centre = Math.sin(anomaly) * (1.914602 - t * (0.004817 + 0.000014 * t))
    + Math.sin(2 * anomaly) * (0.019993 - 0.000101 * t) + Math.sin(3 * anomaly) * 0.000289;
  const node = (125.04 - 1934.136 * t) * RAD;
  const apparent = (long + centre - 0.00569 - 0.00478 * Math.sin(node)) * RAD;
  const tilt = (23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(node)) * RAD;
  const y = Math.pow(Math.tan(tilt / 2), 2), l = long * RAD;
  return {
    declination: Math.asin(Math.sin(tilt) * Math.sin(apparent)),
    equation: 4 / RAD * (y * Math.sin(2 * l) - 2 * ecc * Math.sin(anomaly) + 4 * ecc * y * Math.sin(anomaly) * Math.cos(2 * l)
      - 0.5 * y * y * Math.sin(4 * l) - 1.25 * ecc * ecc * Math.sin(2 * anomaly)),
  };
}

/**
 * The sunset of a day (YYYY-MM-DD) at an event's city: { time: '19:52', place: 'Tampa', known: true }, the time as New
 * York's clocks have it, to the minute. known is false when the city is not one of PLACES and the first stands in.
 * null when the day is not a date.
 */
export function sunsetAt(date, city) {
  const day = dayOf(date);
  if (!day) return null;
  const place = placeOf(city), lat = place.lat * RAD;
  let utc = 1440; // minutes after the day's midnight in UTC, from which each turn works out a closer one
  for (let turn = 0; turn < 3; turn++) {
    const sun = sunAt((day.ms / DAY_MS + utc / 1440 - 10957.5) / 36525);
    const hour = Math.acos(Math.cos(EDGE * RAD) / (Math.cos(lat) * Math.cos(sun.declination)) - Math.tan(lat) * Math.tan(sun.declination)) / RAD;
    utc = 720 + 4 * (hour - place.lon) - sun.equation;
  }
  const local = Math.round(utc) - 60 * behind(day);
  return { time: pad(Math.floor(local / 60)) + ':' + pad(local % 60), place: place.name, known: place.known };
}

/** An event's sunset: its own sunset_time first (own: true), or the one worked out for its date and city. */
export function sunsetOf(event) {
  const e = event || {};
  if (minutesOf(e.sunset_time) !== null) return { time: String(e.sunset_time).slice(0, 5), own: true };
  const s = sunsetAt(e.event_date, e.city);
  return s && { time: s.time, own: false, place: s.place, known: s.known };
}

if (typeof window !== 'undefined') window.SCSUN = { PLACES, placeOf, minutesOf, sunsetAt, sunsetOf };
