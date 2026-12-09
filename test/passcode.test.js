import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPassCode, PASS_ALPHABET, PASS_PATTERN } from '../lib/passcode.js';

test('codes look like SC-XXXX-XXXX-XXXX', () => {
  for (let i = 0; i < 1000; i++) assert.match(newPassCode(), PASS_PATTERN);
});

test('the alphabet leaves out look-alike and sound-alike characters', () => {
  for (const c of '01OILZSGBUVQ' + 'CDEPTJN') assert.equal(PASS_ALPHABET.includes(c), false, c);
  assert.equal(new Set(PASS_ALPHABET).size, PASS_ALPHABET.length);
});

test('every alphabet position can be reached', () => {
  let i = 0;
  const code = newPassCode(() => i++ % PASS_ALPHABET.length);
  assert.equal(code, 'SC-2345-6789-AFHK');
  assert.equal(newPassCode((n) => n - 1), 'SC-YYYY-YYYY-YYYY');
});

test('codes do not repeat across a large batch', () => {
  const seen = new Set();
  for (let i = 0; i < 20000; i++) seen.add(newPassCode());
  assert.equal(seen.size, 20000);
});

test('characters are spread evenly (no modulo bias)', () => {
  const counts = new Map([...PASS_ALPHABET].map((c) => [c, 0]));
  const n = 5000;
  for (let i = 0; i < n; i++) for (const c of newPassCode().slice(3).replaceAll('-', '')) counts.set(c, counts.get(c) + 1);
  const expected = (n * 12) / PASS_ALPHABET.length;
  for (const [c, k] of counts) assert.ok(Math.abs(k - expected) < expected * 0.1, `${c} appeared ${k} times, expected about ${expected}`);
});
