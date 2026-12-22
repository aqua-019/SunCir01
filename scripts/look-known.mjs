#!/usr/bin/env node
// Writes the ASSERT checks' known list (e2e/look/known.json) from the logs of the jobs that ran the checks (step 36).
//
//   node scripts/look-known.mjs <first run's logs> [<later run's logs>...] [--dry]
//
// Each argument is a folder of job logs (every *.log in it) or one log: what
//   gh api repos/<owner>/<repo>/actions/jobs/<job id>/logs
// answers for each "ASSERT checks" job of a CI run, or a local run's output (`npm run test:look > look.log`). The
// first is the first full run (step 36's: run 50940021230, at 6f8a7a1). Each later one is a run of the tree as it then
// stood, and speaks for the view-widths it visited: the last to visit one wins.
//
// It reads three kinds of line: a finding in a failed test's error
//   ASSERT <n> · <view> · <set> · <width> · <element> · <measured>
// the same after `look-known` (a finding the list already covered), and `look-reading <view> at <width> {...}`, which
// every view's test prints, so a view that was read and found clean counts as visited.
//
// What it writes: one entry for each ASSERT and item, with a view of "*", the worst value read, how many findings the
// first full run had of it, and one reason. An item is the element a finding names, without its words and without the
// part of an id that is a row's own number; for ASSERT 9 it is the control's kind. ASSERT 6 counts layers, so its
// findings are one item for the site (the most layers read on a view) and one for the kit's page, which shows every
// component at once and is no view of the site. An item the first run found on view-widths a later run visited again,
// and that no later run finds anywhere, is left out as fixed. ASSERT 4's items are the exception, and are never left
// out: its reading of a chosen link takes the size of a `::before` for a mark, so a touch area that draws nothing
// (step 36's fixes added several) lets a chosen link through where its neighbour is of another width, and a later run
// that does not find one has not shown it fixed (docs/testing.md, "The ASSERT checks"). The entries that name a file
// (the unit tests' own, for the stylesheets) are kept as they stand, and so is the list's `about`.
//
// It then judges the list with the checks' own excuse() and says what it covers: "NOT COVERED" should be empty.
// --dry prints that and writes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { excuse, SETS } from '../e2e/look/verdicts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIST = path.join(ROOT, 'e2e/look/known.json');
const FIRST = 'Found by step 36\'s first full run. Step 37 fixes the common causes.';
const LATER = 'Found by step 36\'s full run after its fixes, not by its first. Step 37 fixes the common causes.';
// The ASSERTs whose finding is a count, and the one whose findings are taken whole, whatever the things counted.
const COUNTS = [2, 6];
const WHOLE = [6];
// The ASSERTs whose items a later run cannot show fixed (the header says why).
const KEEP = [4];
const UNSHOWN = 'not found by the run after the fixes, whose reading takes a touch area\'s size for a mark';

const argv = process.argv.slice(2);
const dry = argv.includes('--dry');
const inputs = argv.filter((a) => !a.startsWith('--'));
if (!inputs.length) {
  console.error('usage: node scripts/look-known.mjs <first run\'s logs> [<later run\'s logs>...] [--dry]');
  process.exit(2);
}

/** A finding line, taken apart. The element may hold " · " inside its quoted words: it ends at the first one outside. */
function parse(text) {
  const parts = text.split(' · ');
  const assert = Number(parts[0].slice(7));
  const [view, set, width] = [parts[1], parts[2], Number(parts[3])];
  const rest = parts.slice(4).join(' · ');
  let quote = false, cut = -1;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '"') quote = !quote;
    else if (!quote && rest.startsWith(' · ', i)) { cut = i; break; }
  }
  const f = { assert, view, set, width, element: cut < 0 ? rest : rest.slice(0, cut), measured: cut < 0 ? '' : rest.slice(cut + 3) };
  // A finding that is a count carries it, as the checks' own findings do.
  const n = COUNTS.includes(assert) && /^(\d+) (accent-filled controls|glass layers)/.exec(f.measured);
  return n ? { ...f, count: Number(n[1]) } : f;
}

/** One run: every finding its logs hold, once, and the view-widths it visited. */
function read(input) {
  const files = fs.statSync(input).isDirectory() ? fs.readdirSync(input).filter((f) => f.endsWith('.log')).sort().map((f) => path.join(input, f)) : [input];
  const seen = new Map(), visited = new Set();
  for (const file of files) {
    for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
      const line = raw.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, '');
      let m = /^\s*[+-]?\s*"(ASSERT \d+ · .*)",?\s*$/.exec(line);
      if (m) {
        let text;
        try { text = JSON.parse(`"${m[1]}"`); } catch { text = m[1]; }
        if (!seen.has(text)) seen.set(text, parse(text));
        continue;
      }
      m = /^look-known (ASSERT \d+ · .*)$/.exec(line.trim());
      if (m) { if (!seen.has(m[1])) seen.set(m[1], parse(m[1])); continue; }
      m = /^look-reading (\S+) at (\d+) \{/.exec(line.trim());
      if (m) { visited.add(`${m[1]} at ${m[2]}`); continue; }
      m = /^\s*[✓✘]\s+\d+ \[look\] › \S+ › (\S+ at \d+)(?: \(retry #\d+\))? \([\d.]+m?s\)\s*$/.exec(line);
      if (m) { visited.add(m[1]); continue; }
      m = /^\s*[✓✘]\s+\d+ \[look\] › .* › ASSERT 9: a press shows within 150 ms: the (.+?)(?: \(retry #\d+\))? \([\d.]+m?s\)\s*$/.exec(line);
      if (m) visited.add(`press: ${m[1].toLowerCase()}`);
    }
  }
  const all = [...seen.values()];
  for (const f of all) visited.add(pairOf(f));
  return { all, visited, files: files.length };
}

// Where a finding was read: its view at its width. A press is timed on the kit's page by a test of its own, one for
// each kind of control, so an ASSERT 9 finding stands for that test and not for the kit page's view.
function pairOf(f) { return f.assert === 9 ? `press: ${f.element.split(':')[0].toLowerCase()}` : `${f.view} at ${f.width}`; }

const [first, ...later] = inputs.map(read);
const again = new Set(later.flatMap((l) => [...l.visited]));
// What stands now: the first run's findings on the view-widths no later run visited, and the later runs' on theirs.
const lastFor = new Map();
later.forEach((l, i) => { for (const p of l.visited) lastFor.set(p, i); });
const fresh = later.flatMap((l, i) => l.all.filter((f) => lastFor.get(pairOf(f)) === i));
const now = [...first.all.filter((f) => !again.has(pairOf(f))), ...fresh];

const form = (element) => element.replace(/"[^"]*"/g, '"…"').replace(/#[\w-]*\d[\w-]*/g, '#…');
const onKit = (f) => f.view.startsWith('kit-');
const itemOf = (f) => (WHOLE.includes(f.assert) ? (onKit(f) ? 'the kit page' : '') : f.assert === 9 ? f.element : form(f.element).replace(/ "…"/g, ''));
// The things a count names, one by one.
const partsOf = (f) => form(f.element).split(' + ').map((x) => x.replace(/^the page's own glass: /, '')).filter((x) => !/^\d+ more$/.test(x));
const keyOf = (f) => `${f.assert} | ${itemOf(f)}`;
const group = (list) => { const m = new Map(); for (const f of list) m.set(keyOf(f), [...(m.get(keyOf(f)) || []), f]); return m; };
const inFirst = group(first.all), inNow = group(now), inFresh = group(fresh);

/** The pattern an entry matches its item with: the element as a failure prints it, with * for its words and for a
 *  row's number; where some findings print words and some none, the element alone (which any of them holds). */
function patternOf(list) {
  const f0 = list[0];
  if (WHOLE.includes(f0.assert)) {
    if (!onKit(f0)) return undefined;
    // The kit page's count: told from a view's by a thing every one of its findings names and no view's does.
    const elsewhere = new Set([...first.all, ...now].filter((f) => f.assert === f0.assert && !onKit(f)).flatMap(partsOf));
    const shared = partsOf(f0).filter((x) => !elsewhere.has(x) && list.every((f) => partsOf(f).includes(x)));
    if (!shared.length) throw new Error(`ASSERT ${f0.assert}: nothing tells the kit page's findings from a view's`);
    return `*${shared[0].replace(/"…"/g, '"*"').replace(/#…/g, '#*')}*`;
  }
  if (f0.assert === 9) return f0.element;
  const forms = [...new Set(list.map((f) => form(f.element)))];
  return (forms.length === 1 ? forms[0] : itemOf(f0)).replace(/"…"/g, '"*"').replace(/#…/g, '#*');
}

const size = (m) => { const x = /^([\d.]+|NaN) × ([\d.]+|NaN) px to the touch \(its box ([\d.]+) × ([\d.]+)\)/.exec(m); return x ? { w: Number(x[1]), h: Number(x[2]), text: x[0] } : null; };
const clean = (m) => m.replace(/,? at scroll \d+( and \d+ more positions?)?/g, '');
const commonest = (texts) => { const t = new Map(); for (const x of texts) t.set(x, (t.get(x) || 0) + 1); return [...t].sort((a, b) => b[1] - a[1])[0][0]; };
const several = (list, of) => new Set(list.map(of)).size > 1;
/** The value an entry gives: the worst its findings read, in the check's own words. */
function measuredOf(assert, list) {
  if (assert === 11) {
    const sizes = list.map((f) => ({ f, s: size(f.measured) })).filter((x) => x.s);
    if (!sizes.length) return commonest(list.map((f) => clean(f.measured)));
    const sound = sizes.filter((x) => !Number.isNaN(x.s.w) && !Number.isNaN(x.s.h));
    const nan = sizes.length - sound.length;
    const cut = (x) => (/clip-path/.test(x.f.measured) ? '; it has a clip-path, which cuts the touch with the paint' : '');
    if (!sound.length) return `${sizes[0].s.text}${cut(sizes[0])}`;
    const least = sound.reduce((a, b) => (Math.min(b.s.w, b.s.h) < Math.min(a.s.w, a.s.h) ? b : a));
    return `${least.s.text}${several(sound, (x) => `${x.s.w} × ${x.s.h}`) ? ', the least' : ''}${cut(least)}${nan ? `; ${nan} more read as NaN px high` : ''}`;
  }
  const least = (re, word) => list.map((f) => ({ f, n: Number((re.exec(f.measured) || [])[1]) })).reduce((a, b) => (b.n < a.n ? b : a)).f.measured + (several(list, (f) => f.measured) ? `, the ${word}` : '');
  if (assert === 4) return least(/([\d.]+):1/, 'lowest');
  if (assert === 13) return least(/^([\d.]+) px/, 'least');
  if (COUNTS.includes(assert)) return clean(list.reduce((a, b) => (b.count > a.count ? b : a)).measured) + (several(list, (f) => f.count) ? ', the most' : '');
  return commonest(list.map((f) => clean(f.measured)));
}
const baseView = (name) => { const set = SETS.find((s) => name.startsWith(`${s}-`)); return set && !name.startsWith('kit-') ? name.slice(set.length + 1) : name; };
const tally = (list) => { const views = new Set(list.map((f) => baseView(f.view))).size; return `${list.length} finding${list.length === 1 ? '' : 's'} on ${views} view${views === 1 ? '' : 's'}`; };

const entries = [], fixed = [], added = [];
for (const key of new Set([...inFirst.keys(), ...inNow.keys()])) {
  const was = inFirst.get(key) || [], is = inNow.get(key) || [], seenAgain = inFresh.get(key) || [];
  const assert = (was[0] || is[0]).assert;
  const wasOn = new Set(was.map(pairOf)), revisited = [...wasOn].filter((p) => again.has(p)), still = new Set(seenAgain.map(pairOf));
  const stillOn = revisited.filter((p) => still.has(p));
  // Fixed: the first run found it on views a later run visited again, and no later run finds it on any view at all.
  const gone = was.length && revisited.length && !seenAgain.length;
  if (gone && !KEEP.includes(assert)) { fixed.push({ key, findings: was.length, revisited: revisited.length, pairs: wasOn.size }); continue; }
  // Where a later run found it gone from some views and not from others, what is left is what that run read.
  const partly = revisited.length > stillOn.length;
  const from = !is.length ? was : partly || !was.length ? seenAgain : is;
  const entry = { assert, view: '*' };
  const pattern = patternOf([...was, ...is]);
  if (pattern !== undefined) entry.element = pattern;
  if (COUNTS.includes(assert)) entry.most = Math.max(...from.map((f) => f.count));
  entry.measured = measuredOf(assert, from)
    + (was.length ? `; ${tally(was)} in the first full run` : '')
    + (later.length && seenAgain.length ? `${was.length ? ',' : ';'} ${tally(seenAgain)} in the run after the fixes` : '')
    + (gone ? `; ${UNSHOWN}` : '');
  entry.reason = was.length ? FIRST : LATER;
  entries.push({ entry, was: was.length, partly, revisited: revisited.length, stillOn: stillOn.length });
  if (!was.length) added.push({ key, findings: is.length, on: [...new Set(is.map(pairOf))].slice(0, 4), measured: entry.measured });
}
// In the list's order the first entry that fits a finding answers for it: an entry with no element comes first of its
// ASSERT, so a view's count is held to the views' own most and only the kit page's goes on to the kit's.
entries.sort((a, b) => a.entry.assert - b.entry.assert || (a.entry.element === undefined ? -1 : 0) - (b.entry.element === undefined ? -1 : 0) || b.was - a.was || String(a.entry.element).localeCompare(String(b.entry.element)));

// The list: its own words about itself, the entries that name a file as they stand, then one for each item.
const old = JSON.parse(fs.readFileSync(LIST, 'utf8'));
const files = old.known.filter((k) => k.file !== undefined);
const known = [...files, ...entries.map((e) => e.entry)];
const line = (k) => `    { ${Object.entries(k).map(([name, v]) => `${JSON.stringify(name)}: ${JSON.stringify(v)}`).join(', ')} }`;
const text = `{\n  "about": ${JSON.stringify(old.about)},\n  "known": [\n${known.map(line).join(',\n')}\n  ]\n}\n`;
JSON.parse(text);
if (!dry) fs.writeFileSync(LIST, text);

// What the checks would now let through, by their own rule.
const viewOf = (f) => { const set = SETS.find((s) => f.view.startsWith(`${s}-`)); return set && !f.view.startsWith('kit-') ? { name: f.view, theme: set } : { name: f.view }; };
const visits = new Map();
for (const f of now) visits.set(pairOf(f), [...(visits.get(pairOf(f)) || []), f]);
let covered = 0; const uncovered = [];
for (const list of visits.values()) {
  const { failing, excused } = excuse(list, known, { view: viewOf(list[0]), set: list[0].set, width: list[0].width });
  covered += excused.length; uncovered.push(...failing);
}
const byAssert = new Map(); for (const e of entries) byAssert.set(e.entry.assert, (byAssert.get(e.entry.assert) || 0) + 1);
console.log(`first run: ${first.all.length} findings in ${inFirst.size} items, from ${first.files} log(s) · later runs: ${again.size} view-widths visited, ${fresh.length} findings · standing now: ${now.length}`);
console.log(`entries: ${files.length} with a file kept, ${entries.length} written · fixed and left out: ${fixed.length} items (${fixed.reduce((n, x) => n + x.findings, 0)} findings of the first run) · new since the first run: ${added.length}`);
console.log(`by the checks' own rule: ${covered} covered, ${uncovered.length} not`);
console.log(`entries by ASSERT: ${[...byAssert].map(([a, n]) => `${a}: ${n}`).join(' · ')}`);
if (fixed.length) { console.log('\nFIXED (left out):'); for (const x of fixed.sort((a, b) => b.findings - a.findings)) console.log(`  ${String(x.findings).padStart(5)}  ASSERT ${x.key}   [gone from all ${x.revisited} view-widths visited again, of ${x.pairs}]`); }
const part = entries.filter((e) => e.partly);
if (part.length) { console.log('\nPARTLY FIXED (kept, with what the later run read):'); for (const e of part) console.log(`  ${String(e.was).padStart(5)}  ASSERT ${e.entry.assert} | ${e.entry.element}   [still on ${e.stillOn} of ${e.revisited} view-widths visited again] → ${e.entry.measured.slice(0, 120)}`); }
if (added.length) { console.log('\nNEW (not in the first run):'); for (const x of added) console.log(`  ${String(x.findings).padStart(5)}  ASSERT ${x.key}   on ${x.on.join(', ')} → ${x.measured.slice(0, 120)}`); }
if (uncovered.length) { console.log('\nNOT COVERED:'); for (const f of uncovered.slice(0, 40)) console.log(`  ASSERT ${f.assert} · ${f.view} · ${f.width} · ${f.element.slice(0, 100)} · ${f.measured.slice(0, 80)}`); }
console.log(dry ? '\n(--dry: nothing written)' : `\nwrote ${path.relative(ROOT, LIST)}`);
if (uncovered.length) process.exitCode = 1;
