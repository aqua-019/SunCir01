// An event's own sunset (step 46): numbers in, a drawing's parts out. The home page's event cards draw it on a canvas
// (ui.js, art()); step 51 draws each Bitcoin receipt with it. One of the shared modules (docs/folders.md): it imports
// nothing, and its last line sets window.SCSUNSET in a browser and nothing in Node. Written for every browser that runs
// modules: no ?. or ??, no object spread.
//
// Pure: no page, no canvas, no clock, no Math.random. The same event on the same day gives the same picture, to the pixel.
//
// What the picture says:
//   - the sky's colours are the time of year: rose and indigo in winter, gold and teal in summer, more of the sun's coral
//     in autumn and a paler light in spring, from the month and, when the event has one, the time the sun sets;
//   - the sun's height is how far off the event is, and on the day itself it touches the water;
//   - where the sun stands, the horizon and the lines on the water are the event's own, from its seed.
//
// Every colour is a mix of the ten it is given, so a picture stays inside its colour set.

const TURN = Math.PI * 2;
const within = (v, low, high) => Math.min(high, Math.max(low, v));

/** A seed (any text) as a function that answers the same row of numbers, each from 0 up to 1, every time. */
export function seeded(text) {
  const s = String(text);
  let a = 2166136261;
  for (let i = 0; i < s.length; i++) { a ^= s.charCodeAt(i); a = Math.imul(a, 16777619); }
  a >>>= 0;
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** The time of year: how much of summer, spring and autumn there is in a month (1 to 12), each from 0 to 1. */
export function season(month, minutes) {
  const turn = TURN * ((within(Number(month) || 1, 1, 12) - 0.5) / 12 - 0.96); // from the shortest day
  // The sun sets at the venue between about 5:20 pm and 8:30 pm: later is nearer to summer.
  const late = typeof minutes === 'number' && minutes >= 0 ? within((minutes - 1040) / 190, 0, 1) : null;
  const summer = 0.5 - 0.5 * Math.cos(turn);
  return { summer: late === null ? summer : summer * 0.6 + late * 0.4, spring: Math.max(0, Math.sin(turn)), autumn: Math.max(0, -Math.sin(turn)) };
}

/** How high the sun stands, from 0 (it touches the water: the day itself, or after) towards 1, months ahead. */
export function height(days) { return typeof days === 'number' && days > 0 ? 1 - Math.exp(-days / 40) : 0; }

const mix = (a, b, share) => a.map((v, i) => v + (b[i] - v) * share);
const css = (c) => 'rgb(' + c.map((v) => Math.round(v)).join(',') + ')';

/** What a set gives: ten colours, each [red, green, blue] from 0 to 255. */
export const COLOURS = Object.freeze(['night', 'dusk', 'rose', 'teal', 'coral', 'gold', 'sun', 'deep', 'sea', 'foam']);

/**
 * The parts, back to front, in a w by h picture:
 *   sky      [{ at, colour }], a gradient's stops from the top (0) to the horizon (1)
 *   horizon  its distance from the top
 *   sun      { x, y, r, colour }, drawn on the sky and cut off by the water
 *   water    the colour below the horizon
 *   dots     [{ x, y, r, colour }], the light on the water, row by row
 * of: { month: 1 to 12, minutes: when the sun sets, after midnight, or null, days: how far off the event is, seed, w, h }.
 */
export function sunset(of, c) {
  const w = of.w, h = of.h, random = seeded(of.seed), now = season(of.month, of.minutes), s = now.summer;
  const horizon = h * (0.5 + 0.12 * random()), x = w * (0.2 + 0.6 * random()), r = Math.min(w, h) * (0.12 + 0.05 * random());
  const up = height(of.days);

  const low = mix(mix(c.rose, mix(c.gold, c.foam, 0.3), s), c.coral, 0.5 * now.autumn);
  const edge = mix(mix(mix(c.rose, c.coral, 0.55), c.gold, s), c.coral, 0.35 * now.autumn);
  const sky = [
    { at: 0, colour: css(mix(c.night, c.teal, 0.5 * s)) },
    { at: 0.45, colour: css(mix(mix(c.dusk, c.rose, 0.4 * (1 - s)), c.teal, 0.7 * s)) },
    { at: 0.78, colour: css(mix(low, c.foam, 0.25 * now.spring)) },
    { at: 1, colour: css(edge) },
  ];
  const sun = { x, y: Math.max(r * 1.25, horizon - r * (2.6 * up - 0.1)), r, colour: css(mix(c.gold, c.sun, 0.6 + 0.35 * up)) };

  // The light on the water: rows of dots that grow towards the viewer, bright under the sun and where a wave turns.
  const rows = 9 + Math.floor(random() * 7), waves = 1.5 + random() * 3, start = random() * TURN, unit = w / 320, dots = [];
  const coral = css(c.coral), gold = css(c.gold), foam = css(c.foam), sea = css(c.sea);
  for (let j = 0; j < rows; j++) {
    const near = j / (rows - 1), y = horizon + (h - horizon) * Math.pow(near, 1.45) * 0.97 + 2 * unit, step = (3.2 + 9 * near) * unit;
    for (let px = j % 2 ? step : step / 2; px < w; px += step) {
      const wave = 0.5 + 0.5 * Math.sin(px / w * TURN * waves + start + j * 0.9), off = (px - x) / w;
      const warm = Math.exp(-off * off * (30 + 60 * (1 - near))) * (0.55 + 0.45 * wave);
      dots.push({ x: px, y, r: step * 0.5 * (0.22 + 0.62 * wave), colour: warm > 0.72 ? gold : warm > 0.42 ? coral : wave > 0.55 ? foam : sea });
    }
  }
  return { sky, horizon, sun, water: css(c.deep), dots };
}

if (typeof window !== 'undefined') window.SCSUNSET = { seeded, season, height, COLOURS, sunset };
