// "The guide" on Payments' two cards (step 52): the repository's own docs, inside the portal. That the whole of
// docs/paypal-turn-on.md is there, that nothing in it leads where the team cannot go, and that the function has the files.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blocksOf, guideOf, wordsOf } from '../lib/admin/guides.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const text = (words) => words.map((w) => (typeof w === 'string' ? w : w.b || w.code || w.a)).join('');
const itemText = (i) => [text(i.x), ...(i.ul || []).map(itemText)].join(' ');
const blockText = (b) => (b.h || b.p ? text(b.h || b.p) : b.rows ? b.rows.map((r) => [text(r.name), ...r.says.map(([, w]) => text(w))].join(' ')).join(' ') : (b.ol || b.ul).map(itemText).join(' '));
const plain = (s) => s.replace(/\s+/g, ' ').trim();

test('the words of a line: bold, code and a link to another site; one inside the repository keeps its words alone', () => {
  assert.deepEqual(wordsOf('Press **Check now** on `x`, at [PayPal](https://paypal.com), [above](#top).'),
    ['Press ', { b: 'Check now' }, ' on ', { code: 'x' }, ', at ', { href: 'https://paypal.com', a: 'PayPal' }, ', above.']);
});

test('the blocks: headings, paragraphs, steps with their own lists, and a table a row at a time', () => {
  const md = 'What it is.\n\n# Title\n\nOne\nline.\n\n## A\n\n1. First\n   goes on:\n   - in\n     it\n2. Second\n\n| N | What | If not |\n|---|---|---|\n| `a` | b | |\n\nMore: [x](x.md).\n\n## B\n\n- c';
  assert.deepEqual(blocksOf(md), [
    { p: ['One line.'] }, { h: ['A'] }, { ol: [{ x: ['First goes on:'], ul: [{ x: ['in it'] }] }, { x: ['Second'] }] },
    { rows: [{ name: [{ code: 'a' }], says: [['What', ['b']]] }] }, { h: ['B'] }, { ul: [{ x: ['c'] }] },
  ]);
  assert.deepEqual(blocksOf(md, ['B']), [{ h: ['B'] }, { ul: [{ x: ['c'] }] }]);
});

test('PayPal’s guide is the whole of docs/paypal-turn-on.md, but the line for whoever has the repository', () => {
  const said = plain(guideOf('paypal').blocks.map(blockText).join(' '));
  const doc = read('docs/paypal-turn-on.md').split(/^# .*\n/m)[1].split(/\n{2,}/);
  const left = doc.filter((c) => /\.md\)/.test(c));
  assert.equal(left.length, 1);
  for (const line of doc.filter((c) => !left.includes(c) && !c.trim().startsWith('|')).join('\n').split('\n')) {
    const words = plain(line.replace(/^\s*(#+|\d+\.|-) /, '').replace(/[*`]/g, ''));
    assert.ok(said.includes(words), words);
  }
  for (const name of ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_ENV', 'PAYPAL_WEBHOOK_ID']) assert.ok(said.includes(name), name);
});

test('Bitcoin’s guide has the parts for the team, each still in docs/bitcoin.md, and none of the repository’s own', () => {
  const { title, blocks } = guideOf('bitcoin');
  assert.equal(title, 'Paying in bitcoin');
  assert.deepEqual(blocks.filter((b) => b.h).map((b) => text(b.h)), ['How it works', 'At the door', 'On Payments', 'Turning it on', 'The settings', 'The choice still open']);
});

test('nothing in either leads to the repository or to a file of it, and there is no third', () => {
  for (const name of ['paypal', 'bitcoin']) assert.doesNotMatch(JSON.stringify(guideOf(name)), /github|\.md\b|<|\]\(/i, name);
  for (const name of ['', 'nope', '../paypal', 'constructor', '__proto__']) assert.equal(guideOf(name), null, name);
});

test('the two files are beside the function that reads them', () => {
  const { functions } = JSON.parse(read('vercel.json'));
  assert.equal(functions['api/admin.js'].includeFiles, 'docs/{bitcoin,paypal-turn-on}.md');
});
