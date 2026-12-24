// Step 50 (schema 13): the pay page's names for its states, and its receipt's words. Pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultDocument, DEFAULT_WORDS } from '../lib/site/default.js';
import { upgrade, WORDS_50 } from '../lib/site/upgrade.js';
import { validate } from '../lib/site/schema.js';
import { WORDS } from '../lib/site/spec.js';
import { asSchema12 } from './fixtures/schema-12.js';

test('schema 13: a schema 12 document comes up to the default with sixteen words more, and the old one is left alone', () => {
  const old = asSchema12(), before = JSON.stringify(old);
  assert.equal(validate(old).ok, false, 'not the current schema');
  assert.deepEqual(upgrade(old), defaultDocument());
  assert.equal(JSON.stringify(old), before);
  assert.equal(WORDS_50.length, 16);
  for (const k of WORDS_50) { assert.ok(WORDS[k], k); assert.ok(DEFAULT_WORDS[k], k); }
});

test('schema 13: the team’s own words are kept, the pay page’s too', () => {
  const own = asSchema12();
  for (const k of Object.keys(own.words).filter((x) => x.startsWith('pay.') && !WORDS[x].vars)) own.words[k] = 'Our own';
  own.words['pay.off.title'] = 'Not online yet';
  const up = upgrade(own);
  for (const k of Object.keys(own.words)) assert.equal(up.words[k], own.words[k], k);
  assert.equal(up.words['pay.receipt.title'], 'Your receipt');
  for (const broken of [{ schema: 12 }, { schema: 12, words: null }, { schema: 12, words: 7 }]) assert.equal(upgrade(broken).schema, 13);
});

test('every word pay.js reads goes to the pay page', () => {
  const js = readFileSync(new URL('../public/pay/pay.js', import.meta.url), 'utf8');
  const read = [...new Set([...js.matchAll(/'(pay\.[a-z_.]+)'/g)].map((m) => m[1]).filter((k) => k !== 'pay.who.adults'))];
  assert.ok(read.length > 50, `${read.length} words`);
  for (const k of read) assert.ok(WORDS[k] && (WORDS[k].browser || []).includes('pay'), k);
});
