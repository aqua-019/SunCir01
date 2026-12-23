#!/usr/bin/env node
// node scripts/drift-tile.mjs: makes public/look/drift.webp, the still picture of the drift (step 45).
//
// It is what the ground shows wherever the particles do not move: with reduced motion, with Motion off, with no WebGL,
// on a phone that saves data, and everywhere in the portal. look.css uses it as a mask over the set's two colours, so
// one picture serves every set.
//
// The numbers are the shader's own (SCShore.DRIFT in public/shore.js: how many, their sizes, how strong by size and by
// how near a tide line), so the two look alike. Two things differ, because a tile of 512 px repeats: the waves along a
// tide line are whole turns of the tile, with the slopes the shader's have on a computer; and there are two
// strengths, each the mean of what it stands for, with the faintest left out, which keeps the picture under 20 KB.
//
// Chromium (Playwright's, a tool of the tests) packs it as WebP without loss. Run it again when a number changes.

import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const SIZE = 512, FAINT = 0.27, STRONG = 0.5, AREA = 1440 * 900;

function numbers() {
  const window = {};
  vm.runInNewContext(readFileSync(new URL('public/shore.js', root), 'utf8'), { window });
  return window.SCShore.DRIFT;
}

/** The tile's strengths, 0 to 1, row by row: every point drawn where the shader would, wrapped at the edges. */
export function tile(D = numbers()) {
  let seed = 9;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const a = new Float64Array(SIZE * SIZE), turn = 2 * Math.PI, step = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let i = Math.round(D.COUNT * SIZE * SIZE / AREA); i > 0; i--) {
    const x = rnd(), y = rnd(), z = rnd() ** D.POWER;
    const w = .5 + .5 * Math.sin(turn * 2 * y + Math.sin(turn * x) * .71 + Math.sin(turn * 2 * x) * .26);
    const strong = (D.ALPHA0 + z * D.ALPHA1) * (D.NEAR0 + w * w * D.NEAR1), size = 1 + z * D.SIZE1, px = x * SIZE, py = y * SIZE;
    for (let v = Math.floor(py - size / 2); v <= py + size / 2; v++) for (let u = Math.floor(px - size / 2); u <= px + size / 2; u++) {
      const r = ((u + .5 - px) ** 2 + (v + .5 - py) ** 2) / (size * size);
      if (r > .25) continue;
      const k = ((v + SIZE) % SIZE) * SIZE + (u + SIZE) % SIZE;
      a[k] += strong * (1 - step(.1, .25, r)) * (1 - a[k]);
    }
  }
  return a;
}

/** The two strengths, as an alpha of 0 to 255. */
export function alpha(a) {
  const mean = (from, to) => { const of = a.filter((v) => v >= from && v < to); return Math.round(of.reduce((sum, v) => sum + v, 0) / of.length * 255); };
  const faint = mean(FAINT, STRONG), strong = mean(STRONG, 2);
  return Uint8Array.from(a, (v) => (v < FAINT ? 0 : v < STRONG ? faint : strong));
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const packed = await page.evaluate(async ({ list, size }) => {
    const c = new OffscreenCanvas(size, size), x = c.getContext('2d'), d = x.createImageData(size, size);
    list.forEach((v, i) => { d.data[i * 4 + 3] = v; });
    x.putImageData(d, 0, 0);
    const b = await c.convertToBlob({ type: 'image/webp', quality: 1 });
    return [...new Uint8Array(await b.arrayBuffer())];
  }, { list: [...alpha(tile())], size: SIZE });
  await browser.close();
  writeFileSync(new URL('public/look/drift.webp', root), Buffer.from(packed));
  console.log(`public/look/drift.webp: ${SIZE} px, ${packed.length} bytes`);
}
