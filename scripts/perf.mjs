#!/usr/bin/env node
// How fast a page loads, as a phone sees it. Dev only: it needs no secret and changes nothing on the site.
//
//   npm run perf                          https://suncirc.vercel.app/
//   npm run perf -- <url>                 any page, such as a preview's address
//   npm run perf -- <url> --out <file>    where the JSON goes (default perf-results/<host>-<time>.json, git-ignored)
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
//
// Long tasks include the particle water, which a headless browser draws in software (no GPU): they are not a phone's
// real cost. Speed Insights (real visitors) answers that.
//
// SC_CHROMIUM=<path> launches that Chromium instead of Playwright's own (a machine with another Playwright's browser).
// The pure parts (reading Resource Timing and the network log into the table) are exported for test/perf.test.js.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_URL = 'https://suncirc.vercel.app/';
export const KINDS = Object.freeze(['document', 'script', 'style', 'font', 'image', 'video', 'api', 'other']);
export const LONG_TASK_NOTE = 'Long tasks include the particle water, which a headless browser draws in software (no GPU): they are not a phone\'s real cost.';
const QUIET_MS = 2000;
const SETTLE_MAX_MS = 20000;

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
// allow timing) takes its size from its match in the log.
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
      continue;
    }
    const bytes = l.cached ? 0 : Number(l.bytes) || 0;
    out.push({
      url: l.url, kind: kindOf({ url: l.url, cdpType: l.type }), bytes,
      from: l.cached ? 'cache' : l.failed && !bytes ? 'failed' : 'network', status: Number(l.status) || null, source: 'log',
    });
  }
  return out;
}

// One load's numbers from its rows: requests, from the network, from the cache, bytes in all and by kind, and how
// many requests of each kind.
export function summarize(rows) {
  const s = { requests: rows.length, network: 0, cache: 0, revalidated: 0, bytes: 0, by: {}, count: {} };
  for (const k of KINDS) { s.by[k] = 0; s.count[k] = 0; }
  for (const r of rows) {
    const k = KINDS.includes(r.kind) ? r.kind : 'other';
    s.count[k] += 1;
    s.by[k] += r.bytes;
    s.bytes += r.bytes;
    if (r.from === 'network') s.network += 1;
    if (r.from === 'cache') s.cache += 1;
    if (r.status === 304) s.revalidated += 1;
  }
  return s;
}

// Long tasks as { count, total } in whole milliseconds.
export function longTasksOf(durations) {
  const list = (durations || []).map(Number).filter((d) => Number.isFinite(d) && d > 0);
  return { count: list.length, total: Math.round(list.reduce((a, b) => a + b, 0)) };
}

const kb = (n) => (n / 1024).toFixed(n >= 10240 ? 0 : 1);
const ms = (n) => (n == null || !Number.isFinite(n) ? '–' : String(Math.round(n)));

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
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((row) => row[i].length)));
  const line = (cells) => cells.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join('  ');
  return [line(head), line(widths.map((w) => '-'.repeat(w))), ...body.map(line)].join('\n');
}

// A share link's address without its token, and whether it had one: { url, share }.
export function shareOf(url) {
  const u = new URL(url);
  const share = u.searchParams.has('_vercel_share');
  u.searchParams.delete('_vercel_share');
  return { url: u.href, share };
}

// The command line: { url, out } or { error }.
export function parseArgs(argv) {
  let url = null;
  let out = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') {
      out = argv[++i];
      if (!out) return { error: '--out needs a file name.' };
    } else if (a.startsWith('--')) return { error: `Unknown option: ${a}` };
    else if (url) return { error: 'Give one address.' };
    else url = a;
  }
  url = url || DEFAULT_URL;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { error: `Not an address: ${url}` };
  }
  if (!/^https?:$/.test(parsed.protocol)) return { error: 'Only http:// and https:// addresses can be measured.' };
  return { url: parsed.href, out };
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

async function measure(context, url, { label, cpu = 1, latency = 0 }) {
  const page = await context.newPage();
  await page.addInitScript(observers);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  if (latency > 0) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: -1, uploadThroughput: -1 });

  const byId = new Map();
  const order = [];
  let last = Date.now();
  const touch = () => { last = Date.now(); };
  cdp.on('Network.requestWillBeSent', (e) => {
    touch();
    if (e.redirectResponse && byId.has(e.requestId)) {
      // a redirect: the earlier hop stays a request of its own; the new hop gets the id from here on
      const prev = byId.get(e.requestId);
      prev.status = e.redirectResponse.status;
      prev.bytes = Number(e.redirectResponse.encodedDataLength) || prev.bytes;
    }
    const r = { url: e.request.url, type: e.type, status: null, bytes: 0, cached: false, failed: false };
    byId.set(e.requestId, r);
    order.push(r);
  });
  cdp.on('Network.requestServedFromCache', (e) => { const r = byId.get(e.requestId); if (r) r.cached = true; });
  cdp.on('Network.responseReceived', (e) => {
    touch();
    const r = byId.get(e.requestId);
    if (!r) return;
    r.status = e.response.status;
    r.type = e.type || r.type;
    if (e.response.fromDiskCache || e.response.fromPrefetchCache || e.response.fromServiceWorker) r.cached = true;
  });
  cdp.on('Network.loadingFinished', (e) => { touch(); const r = byId.get(e.requestId); if (r) r.bytes = Number(e.encodedDataLength) || 0; });
  cdp.on('Network.loadingFailed', (e) => { touch(); const r = byId.get(e.requestId); if (r) r.failed = true; });

  await page.goto(url, { waitUntil: 'load', timeout: 90_000 });
  // then until the network has been quiet for 2 seconds (at most 20 more seconds)
  const started = Date.now();
  while (Date.now() - last < QUIET_MS && Date.now() - started < SETTLE_MAX_MS) await page.waitForTimeout(250);

  const got = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const pick = (e) => ({ name: e.name, initiatorType: e.initiatorType, transferSize: e.transferSize, encodedBodySize: e.encodedBodySize,
      decodedBodySize: e.decodedBodySize, responseStatus: e.responseStatus });
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return {
      nav: nav ? pick(nav) : null,
      ttfb: nav ? nav.responseStart : null,
      resources: performance.getEntriesByType('resource').map(pick),
      fcp: fcp ? fcp.startTime : null,
      lcp: window.__scPerf ? window.__scPerf.lcp : null,
      long: window.__scPerf ? window.__scPerf.long : [],
    };
  });
  await cdp.detach().catch(() => {});
  await page.close();

  const rows = fillGaps(rowsFromTiming(got.nav, got.resources), order);
  return {
    label,
    settings: { cpu_slowdown: cpu, added_latency_ms: latency },
    summary: summarize(rows),
    timings: { ttfb: got.ttfb, fcp: got.fcp, lcp: got.lcp },
    longTasks: longTasksOf(got.long),
    requests: rows,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.error) {
    console.error(args.error);
    console.error('Usage: npm run perf -- [<url>] [--out <file>]');
    process.exit(2);
  }
  const { chromium, devices } = await import('@playwright/test');
  const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
  const browser = await chromium.launch(process.env.SC_CHROMIUM ? { executablePath: process.env.SC_CHROMIUM } : {});
  const target = shareOf(args.url);
  const runs = [];
  try {
    // A share link: the sign-in cookie from a browser of its own, so the measured ones start with empty caches.
    let signIn = [];
    if (target.share) {
      const once = await browser.newContext(iphone);
      await (await once.newPage()).goto(args.url, { waitUntil: 'commit', timeout: 60_000 }).catch(() => {});
      signIn = (await once.cookies()).filter((k) => k.name === '_vercel_jwt');
      await once.close();
      if (!signIn.length) throw new Error('the share link did not sign in (has it expired?)');
    }
    const context = async () => {
      const c = await browser.newContext(iphone);
      if (signIn.length) await c.addCookies(signIn);
      return c;
    };
    const visitor = await context();
    runs.push(await measure(visitor, target.url, { label: 'first' }));
    const slow = await context();
    runs.push(await measure(slow, target.url, { label: 'slow (4x CPU, +150 ms)', cpu: 4, latency: 150 }));
    await slow.close();
    runs.push(await measure(visitor, target.url, { label: 'returning' }));
    await visitor.close();
  } finally {
    await browser.close();
  }

  const at = new Date();
  const result = {
    url: target.url,
    measured_at: at.toISOString(),
    device: 'iPhone 13 (Chromium with its screen, pixel ratio and user agent)',
    note: LONG_TASK_NOTE,
    runs,
  };
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const out = args.out ? resolve(args.out)
    : resolve(root, 'perf-results', `${new URL(target.url).host}-${at.toISOString().replace(/[:.]/g, '-')}.json`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2) + '\n');

  console.log(`${target.url} as an iPhone 13, ${at.toISOString()}`);
  console.log('KB are bytes over the network (Resource Timing\'s transferSize); times in ms from the start of the navigation.\n');
  console.log(formatTable(runs));
  console.log(`\n${LONG_TASK_NOTE}`);
  console.log(`JSON: ${out}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('perf: failed:', err && err.message ? err.message.split('\n')[0] : err);
    process.exit(1);
  });
}
