// Step 18: CLAUDE.md stays short and points into docs/, and docs/ holds together. CLAUDE.md is at most 15,000 bytes;
// every docs/... path it names exists; every file in docs/ is in its "Read before you change" table; and every
// relative link in docs/ (and in CLAUDE.md) leads to a file that exists. Text in code spans and code blocks is not a
// link: `[text](target)` there is the site document's own markup.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLAUDE = readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
const DOCS = readdirSync(path.join(ROOT, 'docs')).filter((f) => f.endsWith('.md')).sort();

// Markdown without its code blocks and code spans.
const prose = (text) => text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');

test('CLAUDE.md is at most 15,000 bytes', () => {
  const bytes = Buffer.byteLength(CLAUDE, 'utf8');
  assert.ok(bytes <= 15000, `CLAUDE.md is ${bytes} bytes`);
});

test('every docs/ path CLAUDE.md names exists', () => {
  const named = [...new Set(CLAUDE.match(/\bdocs\/[A-Za-z0-9_./-]*/g) || [])].map((p) => p.replace(/[.)]+$/, ''));
  assert.ok(named.length > 0);
  const missing = named.filter((p) => !existsSync(path.join(ROOT, p)));
  assert.deepEqual(missing, []);
});

test('every file in docs/ is in the "Read before you change" table', () => {
  const at = CLAUDE.indexOf('## Read before you change');
  assert.ok(at >= 0, 'CLAUDE.md has a "Read before you change" section');
  const rest = CLAUDE.slice(at + 1);
  const next = rest.search(/^## /m);
  const table = next >= 0 ? rest.slice(0, next) : rest;
  const rows = table.split('\n').filter((l) => l.startsWith('|'));
  const missing = DOCS.filter((f) => !rows.some((r) => r.includes(`(docs/${f})`)));
  assert.deepEqual(missing, []);
});

test('every relative link in docs/ and CLAUDE.md resolves', () => {
  const files = [['CLAUDE.md', CLAUDE], ...DOCS.map((f) => [`docs/${f}`, readFileSync(path.join(ROOT, 'docs', f), 'utf8')])];
  const broken = [];
  let links = 0;
  for (const [name, text] of files) {
    for (const m of prose(text).matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue;
      links += 1;
      const file = path.join(ROOT, path.dirname(name), target.split('#')[0]);
      if (!existsSync(file)) broken.push(`${name}: ${target}`);
    }
  }
  assert.ok(links > 0);
  assert.deepEqual(broken, []);
});

test('emptying the payments record: docs/demo.md and docs/payments.md give the same two queries, and both say never again', () => {
  const read = (f) => readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8');
  const queries = (f) => [...read(f).matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]);
  assert.equal(queries('demo.md').length, 2);
  assert.deepEqual(queries('demo.md'), queries('payments.md').slice(0, 2));
  for (const f of ['demo.md', 'payments.md']) assert.match(read(f), /\*\*Never again after launch\.\*\*/, f);
});
