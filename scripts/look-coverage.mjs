#!/usr/bin/env node
// Which CSS rules no view uses (step 36). The ASSERT checks (e2e/look/asserts.spec.js), run with SC_LOOK_COVERAGE=1,
// record for every view and width which rules of every stylesheet the visit used (Chromium's CSS coverage), in
// test-results/look-coverage/<view>-<width>.json: for each stylesheet its path, the length and a hash of its text, and
// the ranges of that text that were used. This merges a folder of those with the files as they are on disk, and lists
// each rule no view used, by file and line.
//
//   node scripts/look-coverage.mjs [folder]          the list (folder: test-results/look-coverage)
//   node scripts/look-coverage.mjs [folder] --json   the same as JSON, for another script to read
//
// What "used" means: the rule matched an element while a view was open, as the view opened it and as the checks walked
// it (a screen at a time, under reduced motion and then with motion put back). So a rule for a hover, a focus, a press
// or a state no view shows is listed though it is alive: the list says where to look, not what to delete. @keyframes,
// @font-face and the other at-rules that hold no style rules are not counted either way.
//
// A stylesheet is matched to its file by the hash of its text: public/<path> for a file, and a page template's own
// <style> for a page's (site/templates/). The views are given the text as it is sent (step 43: the comments and spaces
// out, scripts/build.mjs and lib/site/templates.js), so each is matched as written and as sent. The build keeps every
// rule in its order, so a rule's place in the text sent is its place in the file, whose line is listed. One that matches
// nothing on disk (the file changed since the run, or the dev server made it, as it makes /__test/kit.css) is named and
// left out. It prints paths and counts, and reads no environment file.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lighten } from './build.mjs';
import { withoutComments } from '../lib/site/templates.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const FOLDER = 'test-results/look-coverage';
// At-rules that hold style rules. Any other at-rule with a block (@keyframes, @font-face, @property) holds none.
const GROUPS = new Set(['media', 'supports', 'layer', 'container', 'scope', 'starting-style', 'document']);

/** A text's hash, as a recording gives it (e2e/look/asserts.spec.js, coverageOf). */
export const hashOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/**
 * The style rules of a stylesheet, in order: [{ start, end, line, selector }], each from the first character of its
 * selector to its closing brace, with the line it starts on. A rule inside @media, @supports or @layer is listed as
 * itself; what is nested inside a style rule belongs to that rule.
 */
export function rulesOf(text) {
  const out = [], open = [];
  let from = null, round = 0, line = 1, fromLine = 1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') { line++; continue; }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      for (let k = i; k < stop; k++) if (text[k] === '\n') line++;
      i = stop - 1;
      continue;
    }
    if (from === null && !/\s/.test(ch) && ch !== '}') { from = i; fromLine = line; }
    if (ch === '"' || ch === "'") {
      for (i++; i < text.length && text[i] !== ch; i++) { if (text[i] === '\\') i++; else if (text[i] === '\n') line++; }
      continue;
    }
    if (ch === '(') round++;
    else if (ch === ')') round = Math.max(0, round - 1);
    if (round) continue;
    if (ch === '{') {
      const prelude = text.slice(from === null ? i : from, i).trim();
      const inside = open.length ? open[open.length - 1].kind : 'group';
      const at = /^@([\w-]+)/.exec(prelude);
      const kind = inside !== 'group' ? 'inner' : at ? (GROUPS.has(at[1].toLowerCase()) ? 'group' : 'other') : 'rule';
      open.push({ kind, start: from === null ? i : from, line: fromLine, selector: prelude.replace(/\s+/g, ' ') });
      from = null;
    } else if (ch === '}') {
      const was = open.pop();
      if (was && was.kind === 'rule') out.push({ start: was.start, end: i + 1, line: was.line, selector: was.selector });
      from = null;
    } else if (ch === ';') from = null;
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Ranges ([[start, end], ...]) as one sorted list with none overlapping or touching. */
export function union(ranges) {
  const out = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const last = out[out.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

/**
 * A folder's recordings as one: { visits, sheets: Map(key -> Map(hash -> { key, path, file, hash, length, ranges,
 * visits })) }. Each recording is { view, width, sheets: [{ key, path, file, length, hash, ranges }] }.
 */
export function merge(recordings) {
  const sheets = new Map();
  for (const rec of recordings) {
    for (const s of rec.sheets) {
      if (!sheets.has(s.key)) sheets.set(s.key, new Map());
      const texts = sheets.get(s.key);
      if (!texts.has(s.hash)) texts.set(s.hash, { key: s.key, path: s.path, file: s.file, hash: s.hash, length: s.length, ranges: [], visits: new Set() });
      const had = texts.get(s.hash);
      had.ranges = union([...had.ranges, ...s.ranges]);
      had.visits.add(`${rec.view} at ${rec.width}`);
    }
  }
  return { visits: recordings.length, sheets };
}

/**
 * The rules of a text that no used range reaches: [{ line, selector }], and how many rules there are. The ranges are of
 * `sent`, the text the views were given, when that is not the text as written.
 */
export function unusedOf(text, ranges, sent = text) {
  const rules = rulesOf(text), given = sent === text ? rules : rulesOf(sent);
  if (given.length !== rules.length) throw new Error(`look-coverage: ${rules.length} rules as written and ${given.length} as sent`);
  const used = (rule) => ranges.some(([start, end]) => start < rule.end && end > rule.start);
  return { rules: rules.length, unused: rules.filter((r, i) => !used(given[i])).map((r) => ({ line: r.line, selector: r.selector })) };
}

/** A page template's own <style> blocks: [{ text, line }], the line each text starts on. */
export function stylesIn(html) {
  return [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => {
    const at = m.index + m[0].indexOf('>') + 1;
    return { text: m[1], line: html.slice(0, at).split('\n').length };
  });
}

const walk = (dir, keep) => readdirSync(dir).flatMap((name) => {
  const at = join(dir, name);
  return statSync(at).isDirectory() ? walk(at, keep) : keep(at) ? [at] : [];
});

/**
 * The report: what each stylesheet on disk had used of it, and what could not be matched.
 * { visits, files: [{ file, rules, unused: [{ line, selector }], visits }], unmatched: [{ key, why, visits }], unseen: [file] }
 */
export async function report(merged, { root = ROOT } = {}) {
  const rel = (p) => relative(root, p).split('\\').join('/');
  // What is on disk, as written and as sent: every stylesheet under public/, and every <style> of a page template.
  const disk = new Map();
  for (const at of walk(join(root, 'public'), (p) => p.endsWith('.css'))) {
    const text = readFileSync(at, 'utf8'), path = rel(at).replace(/^public\//, '');
    disk.set('/' + path, { file: rel(at), text, line: 1, texts: new Map([text, await lighten(text, path)].map((t) => [hashOf(t), t])) });
  }
  const pages = new Map();
  for (const at of walk(join(root, 'site/templates'), (p) => p.endsWith('.html'))) {
    const html = readFileSync(at, 'utf8'), sent = stylesIn(withoutComments(html));
    stylesIn(html).forEach((s, i) => {
      const page = { file: `${rel(at)} <style>${i ? ' ' + (i + 1) : ''}`, text: s.text, line: s.line, texts: new Map([s.text, sent[i].text].map((t) => [hashOf(t), t])) };
      for (const hash of page.texts.keys()) pages.set(hash, page);
    });
  }
  const files = [], unmatched = [], seen = new Set();
  for (const [key, texts] of merged.sheets) {
    for (const sheet of texts.values()) {
      const on = sheet.file ? disk.get(sheet.path) : pages.get(sheet.hash);
      if (!on || !on.texts.has(sheet.hash)) {
        unmatched.push({ key, visits: sheet.visits.size, why: sheet.file ? (on ? 'the file is not the text the views were given: run them again' : 'no such file under public/') : 'no page template has this <style>' });
        continue;
      }
      seen.add(on.file);
      const { rules, unused } = unusedOf(on.text, sheet.ranges, on.texts.get(sheet.hash));
      files.push({ file: on.file, rules, unused: unused.map((u) => ({ line: u.line + on.line - 1, selector: u.selector })), visits: sheet.visits.size });
    }
  }
  files.sort((a, b) => a.file.localeCompare(b.file));
  return { visits: merged.visits, files, unmatched, unseen: [...disk.values()].map((d) => d.file).filter((f) => !seen.has(f)).sort() };
}

/** The report as lines for a terminal. */
export function format(r) {
  const n = (count) => `${count} recording${count === 1 ? '' : 's'}`;
  const out = [`${n(r.visits)} (a view at a width each).`, ''];
  const all = r.files.reduce((n, f) => n + f.rules, 0), unused = r.files.reduce((n, f) => n + f.unused.length, 0);
  for (const f of r.files) {
    out.push(`${f.file}: ${f.unused.length} of ${f.rules} rules used by no view (${n(f.visits)} loaded it)`);
    for (const u of f.unused) out.push(`  ${f.file.replace(/ <style>.*$/, '')}:${u.line}  ${u.selector.length > 110 ? u.selector.slice(0, 109) + '…' : u.selector}`);
    if (f.unused.length) out.push('');
  }
  out.push(`In all: ${unused} of ${all} rules used by no view, in ${r.files.length} stylesheets.`);
  for (const u of r.unmatched) out.push(`Left out: ${u.key} (${n(u.visits)}): ${u.why}.`);
  for (const f of r.unseen) out.push(`No view loaded ${f}.`);
  return out;
}

export function parseArgs(argv) {
  const rest = argv.filter((a) => a !== '--json');
  if (rest.length > 1 || rest.some((a) => a.startsWith('-'))) return { error: 'look-coverage: node scripts/look-coverage.mjs [folder] [--json]' };
  return { folder: rest[0] || FOLDER, json: argv.includes('--json') };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.error) { console.error(args.error); process.exit(2); }
  const folder = resolve(args.folder);
  if (!existsSync(folder)) {
    console.error(`look-coverage: no folder ${args.folder}. Run the ASSERT checks with SC_LOOK_COVERAGE=1 first (docs/testing.md).`);
    process.exit(1);
  }
  const recordings = readdirSync(folder).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(folder, f), 'utf8'))).filter((r) => Array.isArray(r.sheets));
  if (!recordings.length) { console.error(`look-coverage: no recording in ${args.folder}.`); process.exit(1); }
  const r = await report(merge(recordings));
  console.log(args.json ? JSON.stringify(r, null, 1) : format(r).join('\n'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
