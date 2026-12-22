#!/usr/bin/env node
// How fast a page loads, as a phone sees it. Dev only: it needs no secret and changes nothing on the site (the portal
// and list modes below sign in to the local stack only, with the seed's owner, and touch only its test data).
//
//   npm run perf                          https://suncirc.vercel.app/
//   npm run perf -- <url>                 any page, such as a preview's address
//   npm run perf -- <url> --no-water      the same with shore.js blocked: the home page without the particle water
//   npm run perf -- <url> --taps          also the two taps on the slow profile: Register to sign-up step 1 showing,
//                                         and a photo to the viewer showing; and the first tap (Register, tapped as
//                                         soon as the page's scripts have run) to show how soon the page answers
//   npm run perf -- <origin> --portal     the portal, local stack only (step 20): the sign-in page and the first screen
//                                         signed in (Today from step 23, the overview before), first and returning,
//                                         its Refresh, then an event's Sign-ups and Editor Mode opened from it
//   npm run perf -- <origin> --list <slug>   the portal's sign-up list on the slow profile: how long one refresh with
//                                         one changed sign-up takes to redraw it (local stack only; seed it with
//                                         `node scripts/test-seed.mjs --big-event` for the 300-sign-up event `big`)
//   npm run perf -- --lab                 every mode above against https://localhost:3443 (npm run dev:local, with
//                                         the seed and --big-event), three runs each, as medians
//   --runs <n>                            repeat each measurement n times and report medians (--lab: 3)
//   --out <file>                          where the JSON goes (default perf-results/<host>-<time>.json, git-ignored)
//
// A preview behind Vercel's sign-in: give its share link (the deployment's Share button, ...?_vercel_share=<token>).
// A separate browser opens it once for Vercel's sign-in cookie, which each measuring browser is given, so their caches
// start empty; the page is then measured at the address without the token, so Vercel's redirect is not counted. The
// token is never printed or saved.
//
// Three loads of the page, each as an iPhone 13 (its screen, pixel ratio, touch and user agent) in Chromium, since the
// slowdowns below need the DevTools Protocol:
//   first      a first visit, nothing cached, no slowdown
//   slow       a first visit with the CPU 4 times slower and about 150 ms added to every request
//   returning  the first visit's tab opened again, with the cache it kept: what a returning phone asks the network for
//
// Per load: requests (and how many were answered by the network, 304s included, or by the browser's cache), bytes by
// type, TTFB, FCP, LCP, and the number and total of long tasks. Bytes are Resource Timing's transferSize (what came
// over the network, headers included, after compression; content-length leaves compressed answers out). Requests that
// Resource Timing does not list (another site's fonts, a video's ranges) are taken from the browser's own network log
// (Network.loadingFinished's encodedDataLength, the same measure), so nothing is missed on either side of a change.
// "gzip KB" is what a text answer sent uncompressed (the local dev server compresses nothing) would weigh gzipped, as
// Vercel sends it; an answer already compressed, or not text, counts as it came.
//
// Step 20: the main thread's time from the start of the load until it settles, from Chrome's own trace (the
// renderer's main thread): busy (every task), JavaScript, and per script its run time (the CPU profiler's self time,
// as DevTools' Bottom-up by URL) and its compile time (v8.compile and v8.compileModule).
//
// Long tasks include the particle water, which a headless browser draws in software (no GPU): they are not a phone's
// real cost. Speed Insights (real visitors) answers that.
//
// SC_CHROMIUM=<path> launches that Chromium instead of Playwright's own (a machine with another Playwright's browser).
// The pure parts (reading Resource Timing, the network log and the trace into the tables) are exported for
// test/perf.test.js.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const DEFAULT_URL = 'https://suncirc.vercel.app/';
export const LAB_URL = 'https://localhost:3443/';
export const KINDS = Object.freeze(['document', 'script', 'style', 'font', 'image', 'video', 'api', 'other']);
export const LONG_TASK_NOTE = 'Long tasks include the particle water, which a headless browser draws in software (no GPU): they are not a phone\'s real cost.';
const QUIET_MS = 2000;
const SETTLE_MAX_MS = 20000;
const SLOW = { cpu: 4, latency: 150 };

// ---------------------------------------------------------------- pure parts

const EXT = [
  [/\.(m?js)$/, 'script'], [/\.css$/, 'style'], [/\.(woff2?|ttf|otf)$/, 'font'],
  [/\.(jpe?g|png|webp|avif|gif|svg|ico)$/, 'image'], [/\.(mp4|mov|webm|m4v)$/, 'video'],
];
const CDP_KIND = { Document: 'document', Script: 'script', Stylesheet: 'style', Font: 'font', Image: 'image', Media: 'video', Fetch: 'api', XHR: 'api' };
const INITIATOR_KIND = { script: 'script', css: null, link: null, img: 'image', image: 'image', video: null, fetch: 'api', xmlhttprequest: 'api', beacon: 'api' };

// What a request is, from its address first (a file's extension), then what loaded it.
export function kindOf({ url, initiatorType, cdpType }) {
  let path = '';
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {
    path = String(url || '').toLowerCase();
  }
  if (path === '/_vercel/image') return 'image'; // step 38: a photo, or a poster, from Vercel Image Optimization
  for (const [re, kind] of EXT) if (re.test(path)) return kind;
  if (cdpType && CDP_KIND[cdpType]) return CDP_KIND[cdpType];
  if (initiatorType === 'navigation') return 'document';
  if (initiatorType && INITIATOR_KIND[initiatorType]) return INITIATOR_KIND[initiatorType];
  if (/^\/api\//.test(path)) return 'api';
  if (initiatorType === 'link' && /fonts\.googleapis\.com$/.test(hostOf(url))) return 'style';
  return 'other';
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

// Resource Timing (the navigation entry and every resource entry, as the page's performance API gives them) as rows:
// { url, kind, bytes, from, status, source: 'timing' }. from is 'network' when bytes came over the network (a 304's
// headers count), 'cache' when the browser answered it itself (transferSize 0 with a body), 'unknown' for another site
// that does not allow timing (every size 0).
export function rowsFromTiming(nav, entries) {
  const rows = [];
  const add = (e, initiatorType) => {
    const t = Number(e.transferSize) || 0;
    const body = Math.max(Number(e.encodedBodySize) || 0, Number(e.decodedBodySize) || 0);
    const from = t > 0 ? 'network' : body > 0 ? 'cache' : 'unknown';
    rows.push({ url: e.name, kind: kindOf({ url: e.name, initiatorType }), bytes: t, from, status: Number(e.responseStatus) || null, source: 'timing' });
  };
  if (nav) add(nav, 'navigation');
  for (const e of entries || []) add(e, e.initiatorType);
  return rows;
}

// The browser's own log adds what Resource Timing did not list. log: [{ url, type, status, bytes, cached, failed }]
// in request order (type is the DevTools Protocol's resource type, bytes its encodedDataLength, cached whether the
// memory or disk cache answered). A logged request is matched to a timing row of the same address, once each;
// unmatched ones become rows of their own (source 'log'). A timing row with every size 0 (another site that does not
// allow timing) takes its size from its match in the log. A logged gzip estimate (gz) goes on its row.
export function fillGaps(rows, log) {
  const out = rows.map((r) => ({ ...r }));
  const open = new Map();
  out.forEach((r, i) => {
    if (!open.has(r.url)) open.set(r.url, []);
    open.get(r.url).push(i);
  });
  for (const l of log || []) {
    if (!l || !l.url || /^(data|blob):/.test(l.url)) continue;
    const queue = open.get(l.url);
    if (queue && queue.length) {
      const r = out[queue.shift()];
      if (r.from === 'unknown') {
        r.bytes = l.cached ? 0 : Number(l.bytes) || 0;
        r.from = l.cached ? 'cache' : r.bytes > 0 ? 'network' : 'unknown';
        if (l.status) r.status = l.status;
      }
      if (l.gz != null && r.from === 'network') r.gz = l.gz;
      continue;
    }
    const bytes = l.cached ? 0 : Number(l.bytes) || 0;
    const row = {
      url: l.url, kind: kindOf({ url: l.url, cdpType: l.type }), bytes,
      from: l.cached ? 'cache' : l.failed && !bytes ? 'failed' : 'network', status: Number(l.status) || null, source: 'log',
    };
    if (l.gz != null && row.from === 'network') row.gz = l.gz;
    out.push(row);
  }
  return out;
}

// One load's numbers from its rows: requests, from the network, from the cache, bytes in all and by kind, how many
// requests of each kind, and the bytes as Vercel would send them (gz: a row's gzip estimate where it has one).
export function summarize(rows) {
  const s = { requests: rows.length, network: 0, cache: 0, revalidated: 0, bytes: 0, gz: 0, by: {}, count: {} };
  for (const k of KINDS) { s.by[k] = 0; s.count[k] = 0; }
  for (const r of rows) {
    const k = KINDS.includes(r.kind) ? r.kind : 'other';
    s.count[k] += 1;
    s.by[k] += r.bytes;
    s.bytes += r.bytes;
    s.gz += r.gz != null ? r.gz : r.bytes;
    if (r.from === 'network') s.network += 1;
    if (r.from === 'cache') s.cache += 1;
    if (r.status === 304) s.revalidated += 1;
  }
  return s;
}

// What a text answer that came uncompressed would weigh gzipped: its header bytes and its body gzipped (level 6,
// what servers commonly use). null when it does not apply (compressed already, not text, no body).
const TEXT = /^(text\/|application\/(json|javascript|xml)|image\/svg)/;
export function gzipEstimate({ mime, encoding, headerBytes, body }) {
  if (encoding || !body || !TEXT.test(String(mime || ''))) return null;
  return (Number(headerBytes) || 0) + gzipSync(Buffer.isBuffer(body) ? body : Buffer.from(String(body))).length;
}

// Long tasks as { count, total } in whole milliseconds.
export function longTasksOf(durations) {
  const list = (durations || []).map(Number).filter((d) => Number.isFinite(d) && d > 0);
  return { count: list.length, total: Math.round(list.reduce((a, b) => a + b, 0)) };
}

// The main thread's time in a Chrome trace (traceEvents from browser.startTracing with the categories in TRACE_CATS):
// { busy, js, gc, scripts: { <script>: { run, compile } } }, in whole milliseconds, for the renderers' main threads
// (CrRendererMain). busy is the time inside tasks (RunTask, not counting a task inside another); js the CPU
// profiler's samples in JavaScript; gc its garbage collector; run a script's self time (its functions' samples, as
// DevTools' Bottom-up by URL); compile its v8.compile and v8.compileModule time on the main thread. A script is named
// by its path (query left out), or by its address on another site. Samples outside any script are left out.
export const TRACE_CATS = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8.execute', 'v8',
  'disabled-by-default-v8.cpu_profiler', 'toplevel', 'loading'];
export function scriptName(url, origin) {
  if (!url) return '';
  try {
    const u = new URL(url);
    return origin && u.origin === origin ? u.pathname : u.origin + u.pathname;
  } catch {
    return String(url);
  }
}
export function mainThread(events, { origin = null } = {}) {
  const list = Array.isArray(events) ? events : (events && events.traceEvents) || [];
  const mains = new Set();
  const renderers = new Set();
  for (const e of list) {
    if (e.ph === 'M' && e.name === 'thread_name' && e.args && e.args.name === 'CrRendererMain') {
      mains.add(e.pid + ':' + e.tid);
      renderers.add(e.pid);
    }
  }
  const onMain = (e) => mains.has(e.pid + ':' + e.tid);
  // busy: the tasks, outermost only
  const tasks = list.filter((e) => e.ph === 'X' && e.name === 'RunTask' && onMain(e) && e.dur > 0).sort((a, b) => a.ts - b.ts);
  let busy = 0;
  const ends = new Map();
  for (const t of tasks) {
    const key = t.pid + ':' + t.tid;
    const end = ends.get(key) || 0;
    if (t.ts >= end) { busy += t.dur; ends.set(key, t.ts + t.dur); } else if (t.ts + t.dur > end) { busy += t.ts + t.dur - end; ends.set(key, t.ts + t.dur); }
  }
  const scripts = {};
  const at = (name) => (scripts[name] = scripts[name] || { run: 0, compile: 0 });
  for (const e of list) {
    if (e.ph !== 'X' || !onMain(e) || !(e.dur > 0)) continue;
    if (e.name === 'v8.compile' || e.name === 'v8.compileModule') {
      const d = e.args && (e.args.data || e.args);
      const name = scriptName(d && (d.url || d.fileName), origin);
      if (name) at(name).compile += e.dur;
    }
  }
  // the CPU profile: Profile (start time) and its ProfileChunks (nodes, samples, timeDeltas), by profile id
  const profiles = new Map();
  for (const e of list) {
    if (e.ph !== 'P' || !renderers.has(e.pid)) continue;
    const id = e.pid + ':' + e.id;
    if (!profiles.has(id)) profiles.set(id, { nodes: new Map(), samples: [], deltas: [] });
    const p = profiles.get(id);
    const data = (e.args && e.args.data) || {};
    if (e.name === 'ProfileChunk') {
      const cp = data.cpuProfile || {};
      for (const n of cp.nodes || []) p.nodes.set(n.id, n);
      for (const s of cp.samples || []) p.samples.push(s);
      for (const d of data.timeDeltas || []) p.deltas.push(d);
    }
  }
  let js = 0;
  let gc = 0;
  for (const p of profiles.values()) {
    for (let i = 0; i < p.samples.length; i++) {
      const dur = i + 1 < p.deltas.length ? Math.max(0, p.deltas[i + 1]) : 0;
      const node = p.nodes.get(p.samples[i]);
      if (!node || !dur) continue;
      const cf = node.callFrame || {};
      if (cf.functionName === '(garbage collector)') { gc += dur; continue; }
      const name = scriptName(cf.url, origin);
      if (!name) continue;
      js += dur;
      at(name).run += dur;
    }
  }
  const ms = (us) => Math.round(us / 1000);
  const out = {};
  for (const [k, v] of Object.entries(scripts)) out[k] = { run: ms(v.run), compile: ms(v.compile) };
  return { busy: ms(busy), js: ms(js), gc: ms(gc), scripts: out };
}

// The middle value of a list of numbers (the mean of the two middle ones for an even count); null for none.
export function median(values) {
  const v = (values || []).filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// Several runs of the same measurement as one, each number the median of its runs: objects key by key (a key missing
// from a run counts as 0 there when the others have a number), arrays and strings from the first run.
export function medianOf(runs) {
  const list = (runs || []).filter((r) => r != null);
  if (!list.length) return null;
  const first = list[0];
  if (typeof first === 'number') return median(list.map((x) => (typeof x === 'number' ? x : 0)));
  if (typeof first !== 'object' || Array.isArray(first)) return first;
  const keys = new Set();
  for (const r of list) if (r && typeof r === 'object') for (const k of Object.keys(r)) keys.add(k);
  const out = {};
  for (const k of keys) {
    const vals = list.map((r) => (r ? r[k] : undefined));
    const sample = vals.find((x) => x !== undefined && x !== null);
    if (typeof sample === 'number') out[k] = median(vals.map((x) => (typeof x === 'number' ? x : 0)));
    else if (sample && typeof sample === 'object' && !Array.isArray(sample)) out[k] = medianOf(vals.map((x) => x || {}));
    else out[k] = sample === undefined ? vals[0] : sample;
  }
  return out;
}

const kb = (n) => (n / 1024).toFixed(n >= 10240 ? 0 : 1);
const ms = (n) => (n == null || !Number.isFinite(n) ? '–' : String(Math.round(n)));

function columns(head, body) {
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((row) => row[i].length)));
  const line = (cells) => cells.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join('  ');
  return [line(head), line(widths.map((w) => '-'.repeat(w))), ...body.map(line)].join('\n');
}

// The table printed after the runs: one row per load.
export function formatTable(runs) {
  const head = ['Load', 'Requests', 'Network', 'Cache', 'KB', 'HTML', 'JS', 'CSS', 'Fonts', 'Images', 'Video', 'API', 'Other', 'TTFB', 'FCP', 'LCP', 'Long tasks'];
  const body = runs.map((r) => {
    const s = r.summary;
    return [r.label, String(s.requests), String(s.network), String(s.cache), kb(s.bytes),
      kb(s.by.document), kb(s.by.script), kb(s.by.style), kb(s.by.font), kb(s.by.image),
      s.count.video ? `${kb(s.by.video)} (${s.count.video})` : '0', kb(s.by.api), kb(s.by.other),
      ms(r.timings.ttfb), ms(r.timings.fcp), ms(r.timings.lcp), `${r.longTasks.count} / ${r.longTasks.total} ms`];
  });
  return columns(head, body);
}

// The main thread per load: busy, JavaScript, garbage collection, then each script that took at least 1 ms (run +
// compile), largest first, at most `top`.
export function formatMainThread(runs, { top = 8 } = {}) {
  const lines = [];
  for (const r of runs) {
    const m = r.mainThread;
    if (!m) continue;
    const list = Object.entries(m.scripts || {}).map(([k, v]) => [k, (v.run || 0) + (v.compile || 0), v])
      .filter((x) => x[1] >= 1).sort((a, b) => b[1] - a[1]).slice(0, top);
    lines.push(`${r.label}: busy ${ms(m.busy)} ms, JavaScript ${ms(m.js)} ms, GC ${ms(m.gc)} ms`);
    for (const [k, total, v] of list) lines.push(`  ${k.padEnd(34)} ${String(Math.round(total)).padStart(6)} ms  (run ${Math.round(v.run || 0)}, compile ${Math.round(v.compile || 0)})`);
  }
  return lines.join('\n');
}

// A step of the portal or a tap: requests, network, KB, gzip KB, scripts, time until usable, busy main thread.
export function formatSteps(steps) {
  const head = ['Step', 'Requests', 'Network', 'Cache', 'KB', 'gzip KB', 'Scripts', 'Usable', 'Busy'];
  const body = steps.map((s) => [s.label, String(s.summary.requests), String(s.summary.network), String(s.summary.cache),
    kb(s.summary.bytes), kb(s.summary.gz), `${s.summary.count.script} (${s.scriptsNetwork || 0} net)`, `${ms(s.usable)} ms`,
    s.mainThread ? `${ms(s.mainThread.busy)} ms` : '–']);
  return columns(head, body);
}

// A share link's address without its token, and whether it had one: { url, share }.
export function shareOf(url) {
  const u = new URL(url);
  const share = u.searchParams.has('_vercel_share');
  u.searchParams.delete('_vercel_share');
  return { url: u.href, share };
}

// The command line: { url, out, water, taps, portal, list, lab, runs } or { error }.
export function parseArgs(argv) {
  const o = { url: null, out: null, water: true, taps: false, portal: false, list: null, lab: false, runs: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') {
      o.out = argv[++i];
      if (!o.out) return { error: '--out needs a file name.' };
    } else if (a === '--list') {
      o.list = argv[++i];
      if (!o.list || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(o.list)) return { error: '--list needs an event\'s slug.' };
    } else if (a === '--runs') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1 || n > 20) return { error: '--runs needs a number from 1 to 20.' };
      o.runs = n;
    } else if (a === '--no-water') o.water = false;
    else if (a === '--taps') o.taps = true;
    else if (a === '--portal') o.portal = true;
    else if (a === '--lab') o.lab = true;
    else if (a.startsWith('--')) return { error: `Unknown option: ${a}` };
    else if (o.url) return { error: 'Give one address.' };
    else o.url = a;
  }
  const url = o.url || (o.lab ? LAB_URL : DEFAULT_URL);
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { error: `Not an address: ${url}` };
  }
  if (!/^https?:$/.test(parsed.protocol)) return { error: 'Only http:// and https:// addresses can be measured.' };
  if ((o.portal || o.list || o.lab) && !isLocal(parsed)) return { error: 'The portal, the list and --lab sign in with the seed\'s owner: local addresses only.' };
  return { ...o, url: parsed.href, runs: o.runs || (o.lab ? 3 : 1) };
}

export function isLocal(u) {
  return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(u.hostname);
}

// ---------------------------------------------------------------- the browser

// Set before the page's own scripts run: long tasks, paints and the largest paint, kept for the end of the load.
function observers() {
  window.__scPerf = { long: [], lcp: null };
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__scPerf.long.push(e.duration); }).observe({ type: 'longtask', buffered: true });
  } catch { /* not supported */ }
  try {
    new PerformanceObserver((l) => { const es = l.getEntries(); if (es.length) window.__scPerf.lcp = es[es.length - 1].startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch { /* not supported */ }
}

// The network log of one page, from the DevTools Protocol, kept from the first request: [{ url, type, status, bytes,
// cached, failed, gz }]. mark() says where a step starts; since(i) is the log from there.
async function watchNetwork(context, page, { cpu = 1, latency = 0, block = [] } = {}) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  // Chrome's own blocking, not page.route: routing turns the browser's cache off, and the returning load needs it.
  if (block.length) await cdp.send('Network.setBlockedURLs', { urls: block });
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  if (latency > 0) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: -1, uploadThroughput: -1 });
  const byId = new Map();
  const order = [];
  const pending = [];
  let last = Date.now();
  const touch = () => { last = Date.now(); };
  const origin = { value: null };
  cdp.on('Network.requestWillBeSent', (e) => {
    touch();
    if (e.redirectResponse && byId.has(e.requestId)) {
      // a redirect: the earlier hop stays a request of its own; the new hop gets the id from here on
      const prev = byId.get(e.requestId);
      prev.status = e.redirectResponse.status;
      prev.bytes = Number(e.redirectResponse.encodedDataLength) || prev.bytes;
    }
    const r = { url: e.request.url, type: e.type, status: null, wire: null, bytes: 0, cached: false, failed: false, mime: null, encoding: null, headerBytes: 0, gz: null };
    byId.set(e.requestId, r);
    order.push(r);
  });
  cdp.on('Network.requestServedFromCache', (e) => { const r = byId.get(e.requestId); if (r) r.cached = true; });
  // What came over the wire: a revalidation answered 304 shows here; responseReceived gives the kept copy's 200. Chrome
  // may send it before or after responseReceived, even after loadingFinished, so settle() looks again (below).
  cdp.on('Network.responseReceivedExtraInfo', (e) => { const r = byId.get(e.requestId); if (r && e.statusCode) r.wire = e.statusCode; });
  cdp.on('Network.responseReceived', (e) => {
    touch();
    const r = byId.get(e.requestId);
    if (!r) return;
    r.status = e.response.status;
    r.type = e.type || r.type;
    r.mime = e.response.mimeType;
    const h = e.response.headers || {};
    r.encoding = h['content-encoding'] || h['Content-Encoding'] || null;
    r.headerBytes = Number(e.response.encodedDataLength) || 0;
    if (e.response.fromDiskCache || e.response.fromPrefetchCache || e.response.fromServiceWorker) r.cached = true;
  });
  cdp.on('Network.loadingFinished', (e) => {
    touch();
    const r = byId.get(e.requestId);
    if (!r) return;
    r.bytes = Number(e.encodedDataLength) || 0;
    // A 304 has no body: the browser's kept copy would be gzipped as if it had been sent, so it keeps its own bytes.
    if (!r.cached && r.status !== 304 && r.wire !== 304 && r.bytes > 0 && !r.encoding && TEXT.test(String(r.mime || '')) && origin.value && r.url.startsWith(origin.value)) {
      pending.push(cdp.send('Network.getResponseBody', { requestId: e.requestId }).then((b) => {
        const body = b.base64Encoded ? Buffer.from(b.body, 'base64') : Buffer.from(b.body);
        // Fewer bytes over the wire than the body: a revalidation answered 304, whatever the events said.
        if (r.bytes < body.length) return;
        r.gz = gzipEstimate({ mime: r.mime, encoding: r.encoding, headerBytes: r.headerBytes, body });
      }).catch(() => {}));
    }
  });
  cdp.on('Network.loadingFailed', (e) => { touch(); const r = byId.get(e.requestId); if (r) r.failed = true; });
  return {
    cdp, order,
    setOrigin(o) { origin.value = o; },
    quietFor: () => Date.now() - last,
    async settle(page) {
      const started = Date.now();
      while (Date.now() - last < QUIET_MS && Date.now() - started < SETTLE_MAX_MS) await page.waitForTimeout(250);
      await Promise.all(pending.splice(0));
      // a 304 whose ExtraInfo came after loadingFinished: its body was the kept copy, so it keeps its own bytes
      for (const r of order) if (r.wire === 304) r.gz = null;
    },
    mark: () => order.length,
    since: (i) => order.slice(i),
  };
}

async function timingOf(page, since = 0) {
  return page.evaluate((from) => {
    const nav = performance.getEntriesByType('navigation')[0];
    const pick = (e) => ({ name: e.name, initiatorType: e.initiatorType, transferSize: e.transferSize, encodedBodySize: e.encodedBodySize,
      decodedBodySize: e.decodedBodySize, responseStatus: e.responseStatus, startTime: e.startTime });
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    const dcl = nav ? nav.domContentLoadedEventEnd : null;
    return {
      nav: nav && !from ? pick(nav) : null,
      ttfb: nav ? nav.responseStart : null,
      dcl,
      resources: performance.getEntriesByType('resource').filter((e) => e.startTime >= from).map(pick),
      fcp: fcp ? fcp.startTime : null,
      lcp: window.__scPerf ? window.__scPerf.lcp : null,
      long: window.__scPerf ? window.__scPerf.long : [],
    };
  }, since);
}

// Polled every frame in the page: the first moment (performance.now()) a selector matches a shown element.
function readyWhen(selector) {
  const el = document.querySelector(selector);
  if (el && (el.offsetParent !== null || el.getClientRects().length) && !window.__scReady) window.__scReady = performance.now();
  return !!window.__scReady;
}

// One load of a page: { label, settings, summary, timings, longTasks, mainThread, usable, requests }.
async function measure(browser, context, url, { label, cpu = 1, latency = 0, block = [], ready = null, after = null }) {
  const page = await context.newPage();
  await page.addInitScript(observers);
  const net = await watchNetwork(context, page, { cpu, latency, block });
  net.setOrigin(new URL(url).origin);
  await browser.startTracing(page, { categories: TRACE_CATS });
  let traced = true;
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 90_000 });
    let usable = null;
    if (ready) {
      await page.waitForFunction(readyWhen, ready, { polling: 'raf', timeout: 60_000 });
      usable = await page.evaluate(() => window.__scReady);
    }
    // then until the network has been quiet for 2 seconds (at most 20 more seconds)
    await net.settle(page);
    const trace = JSON.parse((await browser.stopTracing()).toString());
    traced = false;
    const got = await timingOf(page);
    const rows = fillGaps(rowsFromTiming(got.nav, got.resources), net.order);
    const result = {
      label,
      settings: { cpu_slowdown: cpu, added_latency_ms: latency, blocked: block },
      summary: summarize(rows),
      timings: { ttfb: got.ttfb, dcl: got.dcl, fcp: got.fcp, lcp: got.lcp },
      usable,
      scriptsNetwork: rows.filter((r) => r.kind === 'script' && r.from === 'network').length,
      longTasks: longTasksOf(got.long),
      mainThread: mainThread(trace, { origin: new URL(url).origin }),
      requests: rows,
    };
    if (after) result.after = await after(page, net);
    return { result, page, net };
  } finally {
    if (traced) await browser.stopTracing().catch(() => {});
  }
}

// A step on a page that is already open: what it asked the network for, how long until `selector` shows, and the main
// thread meanwhile. start(page) begins the step (a tap, a new address) inside the page.
async function step(browser, page, net, { label, start, selector }) {
  await page.evaluate(() => { window.__scReady = null; });
  const mark = net.mark();
  const t0 = await page.evaluate(() => performance.now());
  await browser.startTracing(page, { categories: TRACE_CATS });
  try {
    await page.evaluate(start);
    await page.waitForFunction(readyWhen, selector, { polling: 'raf', timeout: 60_000 });
    const usable = (await page.evaluate(() => window.__scReady)) - t0;
    await net.settle(page);
    const trace = JSON.parse((await browser.stopTracing()).toString());
    const got = await timingOf(page, t0);
    const rows = fillGaps(rowsFromTiming(null, got.resources), net.since(mark));
    const summary = summarize(rows);
    return {
      label, usable, summary,
      scriptsNetwork: rows.filter((r) => r.kind === 'script' && r.from === 'network').length,
      mainThread: mainThread(trace, { origin: new URL(page.url()).origin }),
      requests: rows,
    };
  } catch (err) {
    await browser.stopTracing().catch(() => {});
    throw err;
  }
}

// Time in the page from a tap (el.click(), which runs the page's handlers at once) to `selector` showing and the next
// frame painted: { shown, painted } in ms.
async function tapTime(page, tapSel, shownSel) {
  return page.evaluate(async ([tap, shown]) => {
    const el = document.querySelector(tap);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 50)));
    const t0 = performance.now();
    el.click();
    const seen = () => { const s = document.querySelector(shown); return s && s.getClientRects().length ? s : null; };
    while (!seen()) await new Promise((ok) => requestAnimationFrame(ok));
    const t1 = performance.now();
    await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
    return { shown: t1 - t0, painted: performance.now() - t0 };
  }, [tapSel, shownSel]);
}

// The local dev server's certificate is made afresh at each start and signed by nobody. Chrome keeps nothing in its
// cache from a site whose certificate it had to ignore, so a returning load would ask for everything again: the
// browser is told to trust that one key instead (--ignore-certificate-errors-spki-list, as Web Page Replay does).
async function localKey(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !isLocal(u)) return null;
  const tls = await import('node:tls');
  const { createHash } = await import('node:crypto');
  return new Promise((ok, fail) => {
    const s = tls.connect({ host: '127.0.0.1', port: Number(u.port || 443), servername: 'localhost', rejectUnauthorized: false }, () => {
      const key = s.getPeerX509Certificate().publicKey.export({ type: 'spki', format: 'der' });
      s.end();
      ok(createHash('sha256').update(key).digest('base64'));
    });
    s.on('error', fail);
  });
}

// A phone's context. On the local server also ignoreHTTPSErrors, for the requests the script itself sends (sign-in, a
// check-in): the browser already trusts the key, so its own requests have no error to ignore and are cached as usual.
function phone(iphone, url) {
  return { ...iphone, ignoreHTTPSErrors: isLocal(new URL(url)) };
}

async function launch(url) {
  const { chromium, devices } = await import('@playwright/test');
  const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
  const opts = process.env.SC_CHROMIUM ? { executablePath: process.env.SC_CHROMIUM } : {};
  const key = await localKey(url);
  if (key) opts.args = ['--ignore-certificate-errors-spki-list=' + key];
  const browser = await chromium.launch(opts);
  return { browser, iphone };
}

// ---------------------------------------------------------------- the modes

// The page's three loads (and, with taps, the two taps and the first tap).
async function pageLoads(browser, iphone, target, { water, taps, signIn = [] }) {
  const context = async () => {
    const c = await browser.newContext(phone(iphone, target.url));
    if (signIn.length) await c.addCookies(signIn);
    return c;
  };
  const block = water ? [] : ['*/shore.js*'];
  const runs = [];
  const visitor = await context();
  let m = await measure(browser, visitor, target.url, { label: 'first', block });
  runs.push(m.result);
  await m.page.close();
  const slow = await context();
  m = await measure(browser, slow, target.url, {
    label: 'slow (4x CPU, +150 ms)', block, cpu: SLOW.cpu, latency: SLOW.latency,
    after: taps ? async (page) => ({
      register: await tapTime(page, '[data-sc-open="reg"]', '#sc-reg[open] [data-title]'),
      photo: await tapTime(page, '[data-light]', '#sc-light[open] .lb'),
    }) : null,
  });
  runs.push(m.result);
  await m.page.close();
  await slow.close();
  m = await measure(browser, visitor, target.url, { label: 'returning', block });
  runs.push(m.result);
  await m.page.close();
  await visitor.close();
  if (taps) runs.push(await firstTap(browser, context, target.url, block));
  return runs;
}

// How soon the page answers: on the slow profile, Register is tapped as soon as the page's own scripts have run
// (DOMContentLoaded), and step 1 shows at `usable` ms from the start of the load.
async function firstTap(browser, context, url, block) {
  const c = await context();
  const page = await c.newPage();
  await page.addInitScript(observers);
  const net = await watchNetwork(c, page, { ...SLOW, block });
  net.setOrigin(new URL(url).origin);
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(() => {
        const t0 = performance.now();
        const b = document.querySelector('[data-sc-open="reg"]');
        window.__scTap = { at: t0 };
        if (b) b.click();
        const look = () => {
          const s = document.querySelector('#sc-reg[open] [data-title]');
          if (s) window.__scTap.shown = performance.now(); else requestAnimationFrame(look);
        };
        look();
      }, 0);
    });
  });
  await page.goto(url, { waitUntil: 'load', timeout: 90_000 });
  await page.waitForFunction(() => window.__scTap && window.__scTap.shown, null, { timeout: 60_000 });
  const t = await page.evaluate(() => ({ ...window.__scTap, dcl: performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd }));
  await page.close();
  await c.close();
  return { label: 'first tap (slow)', tap: { dcl: t.dcl, tapped: t.at, shown: t.shown, wait: t.shown - t.at } };
}

// The seed's owner, from .env.test: never printed. Signed in once per run of this script (the sign-in limit is 10 tries
// an address in 15 minutes), and each context that needs it starts from that session's cookies.
let ownerSession = null;
async function ownerContext(browser, iphone, origin) {
  if (!ownerSession) {
    const { loadEnvFile } = await import('./env-file.mjs');
    loadEnvFile(join(dirname(fileURLToPath(import.meta.url)), '..', '.env.test'));
    const email = process.env.SC_OWNER_EMAIL;
    const password = process.env.SC_OWNER_PASSWORD;
    if (!email || !password) throw new Error('no SC_OWNER_EMAIL / SC_OWNER_PASSWORD in .env.test: run node scripts/test-seed.mjs');
    const first = await browser.newContext(phone(iphone, origin));
    const res = await first.request.post(origin + '/api/admin/login', { data: { email, password }, headers: { origin } });
    if (!res.ok()) throw new Error(`the seed's owner could not sign in (${res.status()})`);
    ownerSession = await first.storageState();
    await first.close();
  }
  return browser.newContext({ ...phone(iphone, origin), storageState: ownerSession });
}

const SEL = {
  signin: '[data-screen="signin"] #si-email',
  // The first screen signed in: Today's rows (step 23), or the overview's event cards before it, so the same script
  // measures both sides of the change.
  first: '[data-bind="needs"] > li, [data-bind="events"] .ev-card',
  refreshed: 'body[data-sc-refreshed]',
  signups: '[data-bind="ev-list"] [data-reg]',
  editor: '[data-screen="editor"] .ed-tree > *',
};

// The first screen's Refresh: from the tap until the status line's "Loading…" has gone, which happens once the answer
// is drawn (the same task), and the next frame.
const REFRESH = `(() => {
  const s = document.querySelector('[data-bind="status"]');
  document.body.removeAttribute('data-sc-refreshed');
  document.querySelector('.screen:not([hidden]) [data-act="refresh"]').click();
  const mo = new MutationObserver(() => { if (!s.textContent) { mo.disconnect(); document.body.setAttribute('data-sc-refreshed', ''); } });
  mo.observe(s, { childList: true, characterData: true, subtree: true });
})()`;

// The portal on a phone: the sign-in page first and returning, the first screen signed in first and returning, its
// Refresh, and from it an event's Sign-ups and Editor Mode.
async function portal(browser, iphone, origin, slug) {
  const url = origin + '/admin/';
  const out = [];
  const anon = await browser.newContext(phone(iphone, origin));
  let m = await measure(browser, anon, url, { label: 'sign-in page, first', ready: SEL.signin });
  out.push(m.result);
  await m.page.close();
  m = await measure(browser, anon, url, { label: 'sign-in page, returning', ready: SEL.signin });
  out.push(m.result);
  await m.page.close();
  await anon.close();

  const owner = await ownerContext(browser, iphone, origin);
  m = await measure(browser, owner, url, { label: 'signed in, first', ready: SEL.first });
  out.push(m.result);
  out.push(await step(browser, m.page, m.net, { label: 'signed in, Refresh', start: REFRESH, selector: SEL.refreshed }));
  out.push(await step(browser, m.page, m.net, { label: `Sign-ups of ${slug}, opened`, start: `location.hash = '#event/${slug}'`, selector: SEL.signups }));
  out.push(await step(browser, m.page, m.net, { label: 'Editor Mode, opened', start: 'location.hash = \'#editor\'', selector: SEL.editor }));
  await m.page.close();
  m = await measure(browser, owner, url, { label: 'signed in, returning', ready: SEL.first });
  out.push(m.result);
  await m.page.close();
  await owner.close();
  return out;
}

// The list's redraw on the slow profile: the event's Sign-ups open on a phone; another "phone" (a request signed in as
// the owner) checks one person in or out; Refresh; the time from the answer's arrival to the frame after the list
// changed. Three refreshes, each changing a different sign-up.
async function listRedraw(browser, iphone, origin, slug, times = 3) {
  const context = await ownerContext(browser, iphone, origin);
  const detail = await context.request.get(origin + '/api/admin/event?slug=' + encodeURIComponent(slug));
  if (!detail.ok()) throw new Error(`no event ${slug} (${detail.status()}): seed it with node scripts/test-seed.mjs --big-event`);
  const regs = (await detail.json()).registrations;
  const page = await context.newPage();
  const net = await watchNetwork(context, page, SLOW);
  await page.goto(origin + '/admin/#event/' + slug, { waitUntil: 'load', timeout: 90_000 });
  await page.waitForFunction(readyWhen, SEL.signups, { polling: 'raf', timeout: 60_000 });
  await net.settle(page);
  const out = [];
  for (let i = 0; i < times; i++) {
    const r = regs[(i * 37) % regs.length];
    const p = r.people[0];
    const res = await context.request.post(origin + '/api/admin/checkin', {
      data: { registration_id: r.id, entrant_ids: [p.id], checked_in: !p.checked_in_at }, headers: { origin },
    });
    if (!res.ok()) throw new Error(`check-in failed (${res.status()})`);
    p.checked_in_at = p.checked_in_at ? null : 'now';
    const t = await page.evaluate(async () => {
      const box = document.querySelector('[data-bind="ev-list"]');
      const before = new Set(box.querySelectorAll('[data-reg]'));
      let changed = null;
      const mo = new MutationObserver(() => { if (changed == null) changed = performance.now(); });
      mo.observe(box, { childList: true, subtree: true, attributes: true, characterData: true });
      const from = performance.now();
      document.querySelector('[data-screen="event"] [data-act="refresh"]').click();
      while (changed == null) await new Promise((ok) => requestAnimationFrame(ok));
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
      const painted = performance.now();
      mo.disconnect();
      const entry = performance.getEntriesByType('resource').filter((e) => /\/api\/admin\/event\?/.test(e.name) && e.startTime >= from).pop();
      const after = box.querySelectorAll('[data-reg]');
      let kept = 0;
      after.forEach((n) => { if (before.has(n)) kept++; });
      return { redraw: painted - (entry ? entry.responseEnd : from), answered: entry ? entry.responseEnd - from : null, rows: after.length, kept };
    });
    out.push(t);
    await net.settle(page);
  }
  await page.close();
  await context.close();
  return { label: `list of ${slug}, one refresh`, runs: out, median: median(out.map((x) => x.redraw)), rows: out[0] && out[0].rows };
}

async function repeat(n, fn) {
  const runs = [];
  for (let i = 0; i < n; i++) runs.push(await fn(i));
  return runs;
}

// Several runs of a list of loads or steps (same labels, same order) as one list of medians.
function medianRuns(runsOfRuns) {
  return runsOfRuns[0].map((r, i) => {
    const all = runsOfRuns.map((rs) => rs[i]);
    const strip = (x) => { const { requests, label, ...rest } = x; return rest; };
    return { label: r.label, ...medianOf(all.map(strip)), runs: all.length, requests: r.requests };
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.error) {
    console.error(args.error);
    console.error('Usage: npm run perf -- [<url>] [--no-water] [--taps] [--portal] [--list <slug>] [--lab] [--runs <n>] [--out <file>]');
    process.exit(2);
  }
  const { browser, iphone } = await launch(args.url);
  const target = shareOf(args.url);
  const origin = new URL(target.url).origin;
  const result = { url: target.url, measured_at: new Date().toISOString(), device: 'iPhone 13 (Chromium with its screen, pixel ratio and user agent)', runs_each: args.runs, note: LONG_TASK_NOTE };
  try {
    // A share link: the sign-in cookie from a browser of its own, so the measured ones start with empty caches.
    let signIn = [];
    if (target.share) {
      const once = await browser.newContext(phone(iphone, origin));
      await (await once.newPage()).goto(args.url, { waitUntil: 'commit', timeout: 60_000 }).catch(() => {});
      signIn = (await once.cookies()).filter((k) => k.name === '_vercel_jwt');
      await once.close();
      if (!signIn.length) throw new Error('the share link did not sign in (has it expired?)');
    }
    const lab = args.lab;
    if (lab || !(args.portal || args.list)) {
      result.page = medianRuns(await repeat(args.runs, () => pageLoads(browser, iphone, target, { water: args.water, taps: args.taps || lab, signIn })));
    }
    if (lab) result.page_without_water = medianRuns(await repeat(args.runs, () => pageLoads(browser, iphone, target, { water: false, taps: false, signIn })));
    if (lab || args.portal) result.portal = medianRuns(await repeat(args.runs, () => portal(browser, iphone, origin, lab ? 'jun15' : args.list || 'jun15')));
    if (lab || args.list) {
      const slug = args.list || 'big';
      const runs = await repeat(args.runs, () => listRedraw(browser, iphone, origin, slug));
      result.list = { label: runs[0].label, median: median(runs.map((r) => r.median)), rows: runs[0].rows, runs };
    }
  } finally {
    await browser.close();
  }

  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const out = args.out ? resolve(args.out)
    : resolve(root, 'perf-results', `${new URL(target.url).host.replace(/:/g, '_')}-${result.measured_at.replace(/[:.]/g, '-')}.json`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2) + '\n');

  console.log(`${target.url} as an iPhone 13, ${result.measured_at}${args.runs > 1 ? `, medians of ${args.runs} runs` : ''}`);
  console.log('KB are bytes over the network (Resource Timing\'s transferSize); times in ms from the start of the navigation.\n');
  const loads = (list) => list.filter((r) => r.summary);
  if (result.page) {
    console.log(formatTable(loads(result.page)));
    console.log('\n' + formatMainThread(loads(result.page)));
    for (const r of result.page) {
      if (r.after) console.log(`\nTaps (slow): Register to step 1 ${ms(r.after.register && r.after.register.painted)} ms, a photo to the viewer ${ms(r.after.photo && r.after.photo.painted)} ms`);
      if (r.tap) console.log(`First tap (slow): scripts done at ${ms(r.tap.dcl)} ms, Register tapped at ${ms(r.tap.tapped)}, step 1 at ${ms(r.tap.shown)} (waited ${ms(r.tap.wait)} ms)`);
    }
  }
  if (result.page_without_water) {
    console.log('\nWithout the particle water (shore.js blocked):\n' + formatTable(loads(result.page_without_water)));
    console.log('\n' + formatMainThread(loads(result.page_without_water)));
  }
  if (result.portal) console.log('\nThe portal:\n' + formatSteps(result.portal) + '\n\n' + formatMainThread(result.portal));
  if (result.list) console.log(`\n${result.list.label}: ${result.list.rows} rows, redraw ${ms(result.list.median)} ms (median)`);
  console.log(`\n${LONG_TASK_NOTE}`);
  console.log(`JSON: ${out}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('perf: failed:', err && err.message ? err.message.split('\n')[0] : err);
    process.exit(1);
  });
}
