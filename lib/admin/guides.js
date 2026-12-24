// The guides an owner opens on Payments (step 52): "The guide" on "Is PayPal ready?" is docs/paypal-turn-on.md, and on
// "Is Bitcoin ready?" the parts of docs/bitcoin.md that are for the team. The file is the one copy: change it there, and the
// portal says it from the next deployment on. vercel.json puts both files beside the function (includeFiles).
//
// guideOf(name) answers { title, blocks }, or null for a name there is none for. A block is one of:
//   { h: words } a heading, { p: words }, { ol: items } or { ul: items } with items of { x: words, ul: items? },
//   { rows: [{ name: words, says: [[column, words]] }] } a table, one row at a time: a phone has no room for its columns.
// words are texts in order, each a string or { b }, { code } or { href, a }. The browser puts every one on the page as text.
//
// A block that points to another file of the repository is for whoever has the repository, and is left out: nobody else can
// open it. So is a link within the file, whose words stay.

import { readFileSync } from 'node:fs';

const GUIDES = Object.freeze({
  paypal: { title: 'Turning PayPal on', file: new URL('../../docs/paypal-turn-on.md', import.meta.url), parts: null },
  bitcoin: {
    title: 'Paying in bitcoin', file: new URL('../../docs/bitcoin.md', import.meta.url),
    parts: ['How it works', 'At the door', 'On Payments', 'Turning it on', 'The settings', 'The choice still open'],
  },
});

const INLINE = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
export function wordsOf(text) {
  const out = [];
  const say = (t) => { if (t) { if (typeof out.at(-1) === 'string') out[out.length - 1] += t; else out.push(t); } };
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    say(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1]) out.push({ b: m[1] });
    else if (m[2]) out.push({ code: m[2] });
    else if (/^https:\/\//.test(m[4])) out.push({ href: m[4], a: m[3] });
    else say(m[3]);
  }
  say(text.slice(at));
  return out;
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

/** The file's blocks after its title: only the parts named, or all of them. */
export function blocksOf(markdown, parts = null) {
  const text = markdown.slice(markdown.search(/^# /m)).replace(/^# .*\n/, '');
  const blocks = [];
  let take = !parts;
  for (const chunk of text.split(/\n{2,}/).map((c) => c.replace(/^\n+|\s+$/g, '')).filter(Boolean)) {
    const lines = chunk.split('\n');
    const head = /^#{2,3} (.+)$/.exec(lines[0]);
    if (head) {
      if (parts && lines[0].startsWith('## ')) take = parts.includes(head[1]);
      if (take) blocks.push({ h: wordsOf(head[1]) });
    } else if (take && !/\]\([^)]*\.md[#)]/.test(chunk)) {
      if (lines[0].startsWith('|')) {
        const [, ...names] = cells(lines[0]);
        blocks.push({ rows: lines.slice(2).map(cells).map(([name, ...says]) => ({
          name: wordsOf(name), says: says.map((s, i) => [names.length > 1 ? names[i] : '', wordsOf(s)]).filter(([, w]) => w.length),
        })) });
      } else if (/^(\d+\.|-) /.test(lines[0])) {
        const top = [];
        for (const line of lines) {
          const m = /^( *)(?:\d+\.|-) (.+)$/.exec(line);
          const last = top.at(-1);
          if (m && !m[1]) top.push({ x: m[2] });
          else if (m) (last.ul ||= []).push({ x: m[2] });
          else (last.ul?.at(-1) || last).x += ` ${line.trim()}`;
        }
        const done = ({ x, ul }) => ({ x: wordsOf(x), ...(ul ? { ul: ul.map(done) } : {}) });
        blocks.push({ [lines[0].startsWith('-') ? 'ul' : 'ol']: top.map(done) });
      } else blocks.push({ p: wordsOf(lines.map((l) => l.trim()).join(' ')) });
    }
  }
  return blocks;
}

const read = new Map();
export function guideOf(name) {
  if (!Object.hasOwn(GUIDES, name)) return null;
  if (!read.has(name)) {
    const g = GUIDES[name];
    read.set(name, { title: g.title, blocks: blocksOf(readFileSync(g.file, 'utf8'), g.parts) });
  }
  return read.get(name);
}
