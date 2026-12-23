// The evening down the home page (step 46): which of the seven stops (--eve-0, under the hero, to --eve-6, at the foot:
// docs/design/0.8/depth.md) each section stands on, from its place in the team's own order. Each section is one flat ground
// (look.css, lk-eve), and its band blends from the stop above it across its top padding, so the renderer gives each one two
// stops: its own and the one above. Pure, no imports.

const LAST = 6;
// Seven grounds are the seven stops. With more, the night in the middle is longer: these repeat, in turn.
const REPEAT = [3, 4, 2];

// The stops of a page with this many grounds, the hero left out and the footer counted: always from 0 to 6, never back.
// With fewer than seven they spread.
export function stops(count) {
  if (count <= 1) return count === 1 ? [LAST] : [];
  if (count <= LAST + 1) return Array.from({ length: count }, (_, i) => Math.round((i * LAST) / (count - 1)));
  const times = [1, 1, 1, 1, 1, 1, 1];
  for (let i = 0; i < count - LAST - 1; i++) times[REPEAT[i % REPEAT.length]] += 1;
  return times.flatMap((n, stop) => Array(n).fill(stop));
}

// Each section's { at, from }, and the footer's last. steady[i] is true for a section every visitor has. One that is on
// phones only, on computers only, or there once it has something to show takes no place of its own: it has the ground of
// the section above it, so nothing shows where it is missing.
export function grounds(steady) {
  const own = stops(steady.filter(Boolean).length + 1);
  const out = [];
  let from = own[0], next = 0;
  for (const is of [...steady, true]) {
    const at = is ? own[next++] : from;
    out.push({ at, from });
    from = at;
  }
  // With no section every visitor has, the first ones stand under the hero all the same.
  if (own.length === 1) out.forEach((g, i) => { if (i < steady.length) g.at = 0; g.from = 0; });
  return out;
}
