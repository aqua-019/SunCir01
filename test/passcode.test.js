import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

// Step 25: the test seed's sign-ups have fixed pass codes (test/fixtures/seed.json), so the screenshots that show one
// (portal-search, portal-door-found) need no mask. Each is a real code, used once, and none is a code a view sets itself.
test('the test seed\'s pass codes are fixed, each a real code, used once, and none a screenshot view\'s own', () => {
  const seed = JSON.parse(readFileSync(new URL('./fixtures/seed.json', import.meta.url), 'utf8'));
  const codes = seed.signups.map((s) => s.pass_code);
  for (const c of codes) assert.match(c, PASS_PATTERN);
  assert.equal(new Set(codes).size, codes.length, 'one each');
  const views = readFileSync(new URL('../e2e/support/views.js', import.meta.url), 'utf8');
  const own = new Set(views.match(/SC-[2-9AFHKMRWXY]{4}-[2-9AFHKMRWXY]{4}-[2-9AFHKMRWXY]{4}/g) || []);
  assert.ok(own.size >= 2, 'the views set codes of their own');
  for (const c of codes) assert.ok(!own.has(c), `${c} is not a view's own`);
  const seedScript = readFileSync(new URL('../scripts/test-seed.mjs', import.meta.url), 'utf8');
  assert.match(seedScript, /p_pass_code: s\.pass_code \|\| newPassCode\(\)/, 'the seed uses them');
});
