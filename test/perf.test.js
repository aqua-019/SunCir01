// scripts/perf.mjs (step 17): the pure parts that read Resource Timing and the browser's network log into the table.
// The browser itself is not started here.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kindOf, rowsFromTiming, fillGaps, summarize, longTasksOf, formatTable, parseArgs, shareOf, DEFAULT_URL, KINDS } from '../scripts/perf.mjs';

const S = 'https://suncirc.vercel.app';
const nav = { name: S + '/', transferSize: 25400, encodedBodySize: 25100, decodedBodySize: 120000, responseStatus: 200 };
const entry = (path, initiatorType, transferSize, body = transferSize ? transferSize - 300 : 0, status = 200) => ({
  name: path.startsWith('http') ? path : S + path, initiatorType, transferSize, encodedBodySize: body, decodedBodySize: body, responseStatus: status,
});

test('what a request is: its extension first, then what loaded it', () => {
  assert.equal(kindOf({ url: S + '/ui.js?dpl=dpl_x', initiatorType: 'script' }), 'script');
  assert.equal(kindOf({ url: S + '/ui.css', initiatorType: 'link' }), 'style');
  assert.equal(kindOf({ url: S + '/fonts/v1/barlow-400-latin.woff2', initiatorType: 'css' }), 'font');
  assert.equal(kindOf({ url: S + '/media/thumbs/c31.jpg', initiatorType: 'img' }), 'image');
  assert.equal(kindOf({ url: S + '/media/reel.mp4', initiatorType: 'video' }), 'video');
  assert.equal(kindOf({ url: S + '/api/events', initiatorType: 'fetch' }), 'api');
  assert.equal(kindOf({ url: S + '/', initiatorType: 'navigation' }), 'document');
  assert.equal(kindOf({ url: 'https://fonts.googleapis.com/css2?family=Barlow', initiatorType: 'link' }), 'style');
  assert.equal(kindOf({ url: 'https://fonts.gstatic.com/s/barlow/v13/abc', cdpType: 'Font' }), 'font');
  assert.equal(kindOf({ url: S + '/_vercel/speed-insights/vitals', cdpType: 'Ping' }), 'other');
  assert.equal(kindOf({ url: 'not a url' }), 'other');
});

test('Resource Timing: bytes are transferSize; network, cache and another site that hides its sizes', () => {
  const rows = rowsFromTiming(nav, [
    entry('/ui.js', 'script', 36600),
    entry('/site.js', 'script', 0, 6241),                 // from the cache: no bytes over the network, a body
    entry('/ui.css', 'link', 310, 7552, 304),             // revalidated: the headers came over the network
    entry('https://other.example/x.css', 'link', 0, 0, 0), // another site without Timing-Allow-Origin
  ]);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map((r) => [r.kind, r.bytes, r.from, r.status]), [
    ['document', 25400, 'network', 200],
    ['script', 36600, 'network', 200],
    ['script', 0, 'cache', 200],
    ['style', 310, 'network', 304],
    ['style', 0, 'unknown', null],
  ]);
  assert.ok(rows.every((r) => r.source === 'timing'));
  assert.deepEqual(rowsFromTiming(null, []), []);
});

test('the network log fills what Resource Timing leaves out, and never counts a request twice', () => {
  const rows = rowsFromTiming(nav, [entry('/ui.js', 'script', 36600), entry('https://fonts.googleapis.com/css2?f=1', 'link', 0, 0, 0)]);
  const log = [
    { url: S + '/', type: 'Document', status: 200, bytes: 25390, cached: false },
    { url: S + '/ui.js', type: 'Script', status: 200, bytes: 36590, cached: false },
    { url: 'https://fonts.googleapis.com/css2?f=1', type: 'Stylesheet', status: 200, bytes: 991, cached: false },
    { url: 'https://fonts.gstatic.com/s/barlow/v13/a.woff2', type: 'Font', status: 200, bytes: 16153, cached: false },
    { url: 'https://fonts.gstatic.com/s/barlow/v13/b.woff2', type: 'Font', status: 200, bytes: 15765, cached: true },
    { url: S + '/media/reel.mp4', type: 'Media', status: 206, bytes: 0, cached: false, failed: true },
    { url: 'data:image/png;base64,AAAA', type: 'Image', status: 200, bytes: 0 },
  ];
  const all = fillGaps(rows, log);
  assert.equal(all.length, 6, 'three timing rows, three from the log, no data: address');
  // matched: the timing row keeps its own bytes; the hidden one takes the log's
  assert.equal(all[1].bytes, 36600);
  assert.deepEqual([all[2].bytes, all[2].from, all[2].status], [991, 'network', 200]);
  assert.deepEqual(all.slice(3).map((r) => [r.kind, r.bytes, r.from, r.source]), [
    ['font', 16153, 'network', 'log'],
    ['font', 0, 'cache', 'log'],
    ['video', 0, 'failed', 'log'],
  ]);
  assert.equal(rows[2].bytes, 0, 'the rows given are not changed');
  // the same address twice is two requests, matched in order
  const twice = fillGaps(rowsFromTiming(null, [entry('/media/logo.jpg', 'img', 46218)]), [
    { url: S + '/media/logo.jpg', type: 'Image', bytes: 46200 }, { url: S + '/media/logo.jpg', type: 'Other', bytes: 300 },
  ]);
  assert.deepEqual(twice.map((r) => r.bytes), [46218, 300]);
});

test('summarize: requests, network, cache, revalidated, bytes by kind', () => {
  const s = summarize([
    { kind: 'document', bytes: 25000, from: 'network', status: 200 },
    { kind: 'script', bytes: 300, from: 'network', status: 304 },
    { kind: 'script', bytes: 0, from: 'cache', status: 200 },
    { kind: 'font', bytes: 0, from: 'cache', status: 200 },
    { kind: 'video', bytes: 0, from: 'failed', status: null },
    { kind: 'mystery', bytes: 5, from: 'network', status: 200 },
  ]);
  assert.equal(s.requests, 6);
  assert.equal(s.network, 3);
  assert.equal(s.cache, 2);
  assert.equal(s.revalidated, 1);
  assert.equal(s.bytes, 25305);
  assert.deepEqual(Object.keys(s.by), KINDS);
  assert.equal(s.by.script, 300);
  assert.equal(s.count.script, 2);
  assert.equal(s.count.video, 1);
  assert.equal(s.by.other, 5, 'an unknown kind counts as other');
});

test('long tasks, the table and the command line', () => {
  assert.deepEqual(longTasksOf([51.2, 120.4, 0, 'x']), { count: 2, total: 172 });
  assert.deepEqual(longTasksOf(undefined), { count: 0, total: 0 });
  const run = (label) => ({
    label,
    summary: summarize([{ kind: 'document', bytes: 25600, from: 'network', status: 200 }, { kind: 'video', bytes: 300, from: 'network', status: 206 }]),
    timings: { ttfb: 288.4, fcp: 640, lcp: null },
    longTasks: { count: 3, total: 410 },
  });
  const table = formatTable([run('first'), run('returning')]);
  const lines = table.split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^Load\s+Requests\s+Network\s+Cache\s+KB\s+HTML\s+JS\s+CSS\s+Fonts\s+Images\s+Video\s+API\s+Other\s+TTFB\s+FCP\s+LCP\s+Long tasks$/);
  assert.match(lines[2], /^first\s+2\s+2\s+0\s+25\s+25\s+0\.0 .*0\.3 \(1\).* 288\s+640\s+–\s+3 \/ 410 ms$/);
  assert.ok(lines.every((l) => l.length === lines[0].length), 'the columns line up');

  assert.deepEqual(parseArgs([]), { url: DEFAULT_URL, out: null });
  assert.deepEqual(parseArgs(['https://x.example/', '--out', 'a.json']), { url: 'https://x.example/', out: 'a.json' });
  assert.match(parseArgs(['--out']).error, /needs a file/);
  assert.match(parseArgs(['--fast']).error, /Unknown option/);
  assert.match(parseArgs(['a', 'b']).error, /one address/);
  assert.match(parseArgs(['ftp://x.example/']).error, /Only http/);
  assert.match(parseArgs(['nope']).error, /Not an address/);
});

test('a share link is measured at its address without the token', () => {
  assert.deepEqual(shareOf('https://p.example/?_vercel_share=abc'), { url: 'https://p.example/', share: true });
  assert.deepEqual(shareOf('https://p.example/gallery?x=1&_vercel_share=abc'), { url: 'https://p.example/gallery?x=1', share: true });
  assert.deepEqual(shareOf('https://suncirc.vercel.app/'), { url: 'https://suncirc.vercel.app/', share: false });
});
