// The invoice's code (step 51, lib/bitcoin/code.js) as a phone meets it: drawn as pixels, 200 across, and read back with the
// qr package's own decoder, for both networks and the sample. The browser's drawing of it is in e2e/journeys/bitcoin.spec.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import decodeQR from 'qr/decode.js';
import { codeSvg, lightningCode, onchainCode, SAMPLE_TEXT, QUIET } from '../lib/bitcoin/code.js';

// The few shapes codeSvg draws, as grey pixels: 4 by 4 samples a pixel, as a screen's edges are.
function draw(svg, px) {
  const all = Number(/viewBox="0 0 (\d+)/.exec(svg)[1]), shapes = [];
  const grey = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b; };
  for (const m of svg.matchAll(/<(rect|path) ([^>]*)\/>/g)) {
    const a = Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]])), at = (k) => Number(a[k] || 0);
    if (m[1] === 'rect' && a.stroke) shapes.push({ c: grey(a.stroke), in: (x, y) => { const [l, t, w] = [at('x'), at('y'), at('width')]; const out = x > l - .5 && x < l + w + .5 && y > t - .5 && y < t + w + .5, hole = x > l + .5 && x < l + w - .5 && y > t + .5 && y < t + w - .5; return out && !hole; } });
    else if (m[1] === 'rect') shapes.push({ c: grey(a.fill), in: (x, y) => x >= at('x') && x < at('x') + at('width') && y >= at('y') && y < at('y') + at('height') });
    else if (a.d.includes('a')) { const [, x0, y0, r] = /M([\d.]+) ([\d.]+)a([\d.]+)/.exec(a.d).map(Number); shapes.push({ c: grey(a.fill), in: (x, y) => y <= y0 && Math.hypot(x - x0 - r, y - y0) <= r }); }
    else {
      const on = new Set();
      for (const [, x, y, w] of a.d.matchAll(/M(\d+) (\d+)h(\d+)v1/g)) for (let i = 0; i < w; i++) on.add(`${Number(x) + i},${y}`);
      shapes.push({ c: grey(a.fill), in: (x, y) => on.has(`${Math.floor(x)},${Math.floor(y)}`) });
    }
  }
  const data = new Uint8Array(px * px * 4).fill(255);
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    let sum = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const u = (x + (i + .5) / 4) * all / px, v = (y + (j + .5) / 4) * all / px;
      sum += shapes.findLast((s) => s.in(u, v)).c;
    }
    data.fill(Math.round(sum / 16), (y * px + x) * 4, (y * px + x) * 4 + 3);
  }
  return { width: px, height: px, data };
}

const bech = (n) => Array.from({ length: n }, (_, i) => 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'[(i * 7 + n) % 32]).join('');

test('a Lightning invoice, an address and the sample each read back at 200 pixels', () => {
  const invoice = 'lntb4000' + bech(280), address = 'tb1q' + bech(38);
  const ln = lightningCode(invoice), chain = onchainCode(address, 40000);
  assert.equal(decodeQR(draw(ln.svg, 200)), 'LIGHTNING:' + invoice.toUpperCase());
  assert.equal(decodeQR(draw(chain.svg, 200)), `bitcoin:${address}?amount=0.00040000`);
  assert.equal(decodeQR(draw(codeSvg(SAMPLE_TEXT), 200)), 'SAMPLE ONLY. NOT A PAYMENT ADDRESS');
  assert.deepEqual([ln.text, ln.link, chain.text, chain.link], [invoice, 'lightning:' + invoice, address, `bitcoin:${address}?amount=0.00040000`]);
});

test('the picture: four modules of quiet, our sun, dark on light, and nothing that could run', () => {
  const svg = codeSvg(SAMPLE_TEXT);
  assert.equal(QUIET, 4);
  assert.match(svg, /#f28058/);
  assert.doesNotMatch(svg, /script|href|style|on\w+=|NaN|undefined/);
});

test('the sample’s own file is what the server would draw, and holds those words alone', () => {
  const file = readFileSync(new URL('../public/pay/sample.svg', import.meta.url), 'utf8');
  assert.equal(file.trim(), codeSvg(SAMPLE_TEXT));
});
