// The invoice's code (step 51), drawn on the server with the qr package the pass email uses (lib/qr.js). Server only: the
// browser gets a picture, an SVG with its own colours, and shows it as an <img> from a data: address (the pages' CSP allows
// that), never as markup of the page's own.
//
// Highest error correction (level H: up to 30% of it may be hidden), the 4 modules of quiet the standard asks for, and our
// sun over two waves in the middle, on a patch about a sixth as wide as the code: about 3% of it. test/bitcoin-code.test.js
// reads every kind back at 200 pixels with the package's decoder.
//
// Dark modules on cream in every colour set, never the set's own colours: a scanner needs dark on light.

import encodeQR from 'qr';
import { btc } from '../../public/shared/bitcoin.js';

export const QUIET = 4;
// What a sample's code holds, and all it holds.
export const SAMPLE_TEXT = 'SAMPLE ONLY. NOT A PAYMENT ADDRESS';
const DARK = '#141830', PAPER = '#fff8ec', EYE = '#8f2f26', SUN = '#f28058', WAVE = '#1b5272';
const n = (v) => String(Math.round(v * 100) / 100);

/** An SVG of this text, as wide as its box. */
export function codeSvg(text) {
  const rows = encodeQR(text, 'raw', { ecc: 'high', border: 1 }).slice(1, -1).map((r) => r.slice(1, -1)), size = rows.length, all = size + QUIET * 2, mid = all / 2;
  const patch = Math.round(size * 0.085) + 0.5; // half its width: whole modules, so none is cut
  const eye = (x, y) => (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);
  let d = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const free = (at) => !rows[y][at] || eye(at, y) || (Math.abs(at + 0.5 - size / 2) < patch && Math.abs(y + 0.5 - size / 2) < patch);
      if (free(x)) continue;
      let to = x + 1;
      while (to < size && !free(to)) to++;
      d += `M${x + QUIET} ${y + QUIET}h${to - x}v1h-${to - x}z`;
      x = to;
    }
  }
  const eyes = [[0, 0], [size - 7, 0], [0, size - 7]].map(([x, y]) => `<rect x="${x + QUIET + 0.5}" y="${y + QUIET + 0.5}" width="6" height="6" rx="1.4" fill="none" stroke="${DARK}"/>`
    + `<rect x="${x + QUIET + 2}" y="${y + QUIET + 2}" width="3" height="3" rx=".7" fill="${EYE}"/>`).join('');
  const r = patch * 0.72, wave = (y, w) => `<rect x="${n(mid - w)}" y="${n(y)}" width="${n(w * 2)}" height="${n(r * 0.2)}" rx="${n(r * 0.1)}" fill="${WAVE}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${all} ${all}"><rect width="${all}" height="${all}" fill="${PAPER}"/>`
    + `<path d="${d}" fill="${DARK}" shape-rendering="crispEdges"/>${eyes}`
    + `<path d="M${n(mid - r)} ${n(mid + r * 0.35)}a${n(r)} ${n(r)} 0 0 1 ${n(r * 2)} 0z" fill="${SUN}"/>${wave(mid + r * 0.5, r)}${wave(mid + r * 0.86, r * 0.7)}</svg>`;
}

// What each network's code says, what a wallet's link says, and what is copied. A Lightning invoice carries its amount in
// itself; an address takes it beside it (BIP 21). In capitals a Lightning invoice makes a code a fifth smaller.
export const lightningCode = (invoice) => ({ text: invoice.toLowerCase(), link: 'lightning:' + invoice.toLowerCase(), svg: codeSvg('LIGHTNING:' + invoice.toUpperCase()) });
export function onchainCode(address, sats) {
  const link = `bitcoin:${address}?amount=${btc(sats)}`;
  return { text: address, link, svg: codeSvg(link) };
}
