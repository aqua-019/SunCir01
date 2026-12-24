#!/usr/bin/env node
// A small local stand-in for what Vercel does for this project, for the tests and for local work. Never deployed.
//
//   node scripts/dev-server.mjs              https://localhost:3443, settings from .env.test (or the environment)
//   SC_FAKES=1 node scripts/dev-server.mjs   the same, with Resend, PayPal and Vercel Blob answered by fakes
//   SC_BUILT=1 node scripts/dev-server.mjs   the same, with dist/ served in place of public/ (step 43): the files as
//                                            Vercel serves them, after `npm run build`. The browser tests run so
//                                            (scripts/in-image.mjs, which builds first)
//
// What it does, in Vercel's order:
//   1. Headers: every rule in vercel.json's "headers" whose source matches the path the browser asked for, in order
//      (a later rule wins for the same header), on every answer: files, functions, redirects and 404s. The path a
//      rewrite leads to never picks up headers of its own: / drawn by /api/page has /'s headers, not /api/(.*)'s.
//   1b. Redirects: the first rule in vercel.json's "redirects" whose source matches answers 308 (permanent) or 307
//      with the destination, and the request's query.
//   2. The filesystem: a file under public/, or dist/ (above; a folder answers its index.html), or /api/<name> when
//      api/<name>.js exists. A function is called through the `fetch` handler it exports, with a Web Request.
//   3. Otherwise vercel.json's "rewrites", in order: the first match is resolved against the filesystem again, its
//      query merged with the request's.
//   Before the filesystem, /_vercel/image (step 38, Vercel Image Optimization): an address vercel.json's "images"
//      allows is answered with the original file, whole, so the pages look the same here as they always have; any
//      other is refused, as on Vercel. A photo in the photo store comes from the Blob fake.
// vercel.json is read at start-up, not copied, so the two cannot drift.
//
// A file is sent with a strong ETag, and a browser that revalidates it with If-None-Match gets a 304 with no body, as
// from Vercel (step 20: scripts/perf.mjs counts what a returning visit asks the network for). The page templates are
// read once per process: restart the server after changing one under site/templates/.
//
// HTTPS with a throwaway self-signed certificate made at start-up (openssl): the portal's __Host- cookies are Secure,
// and WebKit does not keep Secure cookies on plain http://localhost. Playwright runs with ignoreHTTPSErrors.
//
// Like Vercel, the server sets x-real-ip, x-forwarded-for, x-vercel-forwarded-for, x-forwarded-host and
// x-forwarded-proto itself and drops whatever the client sent, so the rate limit counts the real connection.
//
// SC_FAKES=1 (tests only, see scripts/fakes.mjs): the process's fetch is wrapped so api.resend.com, PayPal's sandbox
// API and Vercel Blob's API are answered by small fakes and every other outside host is refused; nothing under api/
// or lib/ changes. It also adds /__fakes/* (what the fakes saw, PayPal's approval, Blob's files) and /__test/settings
// (email, PayPal and Blob on or off, through the same environment variables the code reads). Without SC_FAKES those
// paths do not exist.
//
// Keep-alive (step 25): Node's server closes an idle connection after 5 seconds by default, the same time Node's own
// client (https.globalAgent, which Playwright's request fixture uses) keeps one idle for reuse, so a test could send on
// a connection just as the server closed it (seen in step 24's local run as a reset). The server here keeps an idle
// connection KEEP_ALIVE_MS, well past any test client's idle time, and says so in its Keep-Alive header, so the client
// always lets go first. headersTimeout is just above it, as Node asks.
//
// Logs: method, path, status and time. Never a query string, a header, a body or a value from .env.test.

import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, createReadStream, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadEnvFile } from './env-file.mjs';
import { sendBytes } from './serve-bytes.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// The folder the files come from: public/, as they are written, or dist/, as they are sent.
export const servedFolder = (env = process.env) => join(ROOT, env.SC_BUILT === '1' ? 'dist' : 'public');
const PUBLIC = servedFolder();
const API = join(ROOT, 'api');

// How long Node's client keeps an idle connection (https.globalAgent's timeout; undici, behind fetch, keeps one 4
// seconds unless the server's Keep-Alive header says longer, and then a little less than it says), and how long this
// server keeps one: longer, by a wide margin.
export const CLIENT_IDLE_MS = 5000;
export const KEEP_ALIVE_MS = 65_000;
export const HEADERS_TIMEOUT_MS = KEEP_ALIVE_MS + 1000;

export const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
};

// ---------------------------------------------------------------- vercel.json's path patterns

// A Vercel source (path-to-regexp syntax as vercel.json uses it) as a RegExp with named groups:
//   /api/admin/:path*   ":name*" is zero or more segments, the slash before it optional
//   /admin/(.*)         a parenthesised group is a regular expression, numbered from 1
//   /pay                anything else is literal
export function sourceToRegExp(source) {
  let out = '';
  let i = 0;
  let groups = 0;
  while (i < source.length) {
    const c = source[i];
    if (c === '(') {
      let depth = 0;
      let j = i;
      for (; j < source.length; j++) {
        if (source[j] === '(') depth++;
        else if (source[j] === ')' && --depth === 0) break;
      }
      groups++;
      out += `(?<g${groups}>${source.slice(i + 1, j)})`;
      i = j + 1;
      continue;
    }
    if (c === '\\') {
      out += source[i + 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i += 2;
      continue;
    }
    if (c === '/' && source[i + 1] === ':') {
      const m = /^\/:([A-Za-z_][A-Za-z0-9_]*)([*+?]?)/.exec(source.slice(i));
      const [all, name, mod] = m;
      if (mod === '*') out += `(?:/(?<${name}>.*))?`;
      else if (mod === '+') out += `/(?<${name}>.+)`;
      else if (mod === '?') out += `(?:/(?<${name}>[^/]+))?`;
      else out += `/(?<${name}>[^/]+)`;
      i += all.length;
      continue;
    }
    out += c.replace(/[.*+?^${}|[\]\\]/g, '\\$&');
    i++;
  }
  return new RegExp(`^${out}$`);
}

// Fills ":name" and "$1" in a destination from a match.
export function fillDestination(destination, match) {
  const g = match.groups || {};
  return destination
    .replace(/:([A-Za-z_][A-Za-z0-9_]*)[*+?]?/g, (_, name) => (g[name] ?? '').replace(/^\/+/, ''))
    .replace(/\$(\d+)/g, (_, n) => g[`g${n}`] ?? '');
}

export function loadVercelConfig(file = join(ROOT, 'vercel.json')) {
  const config = JSON.parse(readFileSync(file, 'utf8'));
  return {
    rewrites: (config.rewrites || []).map((r) => ({ ...r, re: sourceToRegExp(r.source) })),
    redirects: (config.redirects || []).map((r) => ({ ...r, re: sourceToRegExp(r.source) })),
    headers: (config.headers || []).map((h) => ({ ...h, re: sourceToRegExp(h.source) })),
    images: config.images || null,
  };
}

// A rule's "has" and "missing" conditions against the request's query. Only "query" is used in vercel.json; any other
// type is refused rather than ignored, so a rule here never applies where Vercel's would not.
function conditionHolds(cond, query) {
  if (cond.type !== 'query') throw new Error(`dev-server: a "${cond.type}" condition is not supported`);
  if (!query.has(cond.key)) return false;
  if (cond.value === undefined) return true;
  if (typeof cond.value !== 'string') throw new Error('dev-server: only a string value is supported in a condition');
  return query.getAll(cond.key).some((v) => new RegExp(`^(?:${cond.value})$`).test(v));
}

// The headers vercel.json gives this path (and query, for rules with "has" or "missing"), in rule order: a later rule
// wins for the same name.
export function headersFor(config, pathname, query = new URLSearchParams()) {
  const out = new Map();
  for (const rule of config.headers) {
    if (!rule.re.test(pathname)) continue;
    if ((rule.has || []).some((c) => !conditionHolds(c, query))) continue;
    if ((rule.missing || []).some((c) => conditionHolds(c, query))) continue;
    for (const { key, value } of rule.headers) out.set(key.toLowerCase(), value);
  }
  return out;
}

// The redirect vercel.json gives this address: { status, location } or null. The request's query goes along.
export function redirectFor(config, url) {
  for (const r of config.redirects || []) {
    const m = r.re.exec(url.pathname);
    if (!m) continue;
    const dest = new URL(fillDestination(r.destination, m), url);
    for (const [k, v] of url.searchParams) if (!dest.searchParams.has(k)) dest.searchParams.append(k, v);
    const status = r.statusCode || (r.permanent === false ? 307 : 308);
    return { status, location: dest.origin === url.origin ? dest.pathname + dest.search : dest.href };
  }
  return null;
}

// ---------------------------------------------------------------- vercel.json's images

// What /_vercel/image?url=&w=&q= asks for, by vercel.json's "images" (its patterns are regular expressions): { path } of
// a file this site serves, { remote } for a file on an allowed host, or { status } when Vercel would refuse it.
export function imageFor(images, query) {
  if (!images) return { status: 404 };
  const src = query.get('url') || '';
  const listed = (key, allowed) => /^\d+$/.test(query.get(key) || '') && allowed.includes(Number(query.get(key)));
  if (!listed('w', images.sizes) || !listed('q', images.qualities)) return { status: 400 };
  const fits = (pattern, url) => ['protocol', 'hostname', 'port', 'pathname', 'search'].every((k) => pattern[k] === undefined
    || (k === 'protocol' ? url.protocol === pattern[k] + ':' : k === 'search' ? url.search === pattern[k] : new RegExp(pattern[k]).test(url[k])));
  const local = src.startsWith('/') && !src.startsWith('//');
  let url;
  try {
    url = local ? new URL(src, 'https://localhost') : new URL(src);
  } catch {
    return { status: 400 };
  }
  if (!(local ? images.localPatterns : images.remotePatterns).some((p) => fits(p, url))) return { status: 400 };
  return local ? { path: url.pathname } : { remote: url };
}

// ---------------------------------------------------------------- the filesystem

// { kind: 'file', file } or { kind: 'function', name } for a path, or null.
export function resolvePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;

  const fn = /^\/api\/([a-z0-9-]+)\/?$/.exec(decoded);
  if (fn && existsSync(join(API, `${fn[1]}.js`))) return { kind: 'function', name: fn[1] };
  if (decoded.startsWith('/api/')) return null;

  const file = normalize(join(PUBLIC, decoded));
  if (file !== PUBLIC && !file.startsWith(PUBLIC + sep)) return null;
  try {
    const st = statSync(file);
    if (st.isFile()) return { kind: 'file', file };
    if (st.isDirectory()) {
      const index = join(file, 'index.html');
      if (statSync(index, { throwIfNoEntry: false })?.isFile()) return { kind: 'file', file: index };
    }
  } catch {
    // not there
  }
  return null;
}

// Where a request ends up: the filesystem first, then the first rewrite that matches. { target, url } or null.
export function route(config, url) {
  const direct = resolvePath(url.pathname);
  if (direct) return { target: direct, url };
  for (const r of config.rewrites) {
    const m = r.re.exec(url.pathname);
    if (!m) continue;
    const dest = new URL(fillDestination(r.destination, m), url);
    for (const [k, v] of url.searchParams) if (!dest.searchParams.has(k)) dest.searchParams.append(k, v);
    const target = resolvePath(dest.pathname);
    return target ? { target, url: dest } : null;
  }
  return null;
}

// ---------------------------------------------------------------- answers

const fnCache = new Map();
async function loadFunction(name) {
  if (!fnCache.has(name)) fnCache.set(name, import(pathToFileURL(join(API, `${name}.js`)).href).then((m) => m.default));
  return fnCache.get(name);
}

function clientAddress(req) {
  return String(req.socket.remoteAddress || '').replace(/^::ffff:/, '') || '127.0.0.1';
}

const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection', 'te', 'trailer']);
const SET_BY_PLATFORM = ['x-real-ip', 'x-forwarded-for', 'x-vercel-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto'];

export function webRequest(req, url) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (k.startsWith(':') || HOP.has(k) || SET_BY_PLATFORM.includes(k)) continue;
    headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  }
  const ip = clientAddress(req);
  headers.set('x-real-ip', ip);
  headers.set('x-forwarded-for', ip);
  headers.set('x-vercel-forwarded-for', ip);
  headers.set('x-forwarded-host', req.headers.host || url.host);
  headers.set('x-forwarded-proto', 'https');
  const method = req.method.toUpperCase();
  const init = { method, headers };
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = Readable.toWeb(req);
    init.duplex = 'half';
  }
  return new Request(url, init);
}

async function sendWebResponse(res, response, extra, method) {
  const headers = {};
  for (const [k, v] of extra) headers[k] = v;
  response.headers.forEach((v, k) => {
    if (k !== 'set-cookie') headers[k] = v;
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) headers['set-cookie'] = cookies;
  res.writeHead(response.status, headers);
  if (!response.body || method === 'HEAD') {
    res.end();
    return;
  }
  Readable.fromWeb(response.body).pipe(res);
}

function sendFile(req, res, file, extra) {
  const st = statSync(file);
  sendBytes(req, res, {
    // A strong tag from the file's size and time, so a browser that revalidates gets a 304 (step 20), as from Vercel.
    etag: `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`,
    size: st.size,
    type: CONTENT_TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
    open: (start, end) => createReadStream(file, { start, end }),
    extra,
    // What Vercel sends for a static file.
    cacheControl: 'public, max-age=0, must-revalidate',
  });
}

// The optimizer's answer here: the original, with nothing resized, and as on Vercel with the photo's own Cache-Control, so
// a returning visit asks for no photo again (step 42). blobFile(pathname): the Blob fake's file, or null.
function sendImage(req, res, config, url, extra, blobFile) {
  const image = imageFor(config.images, url.searchParams);
  const found = image.path ? resolvePath(image.path) : null;
  if (found?.kind === 'file') {
    const kept = headersFor(config, image.path).get('cache-control');
    return sendFile(req, res, found.file, kept ? new Map([...extra, ['cache-control', kept]]) : extra);
  }
  const stored = image.remote && blobFile(decodeURIComponent(image.remote.pathname.slice(1)));
  if (stored) {
    return sendBytes(req, res, {
      size: stored.bytes.length, type: stored.type, extra, cacheControl: 'public, max-age=0, must-revalidate',
      open: (start, end) => Readable.from([stored.bytes.subarray(start, end + 1)]),
    });
  }
  res.writeHead(image.status || 404, { ...Object.fromEntries(extra), 'content-type': 'text/plain; charset=utf-8' });
  res.end('The picture could not be made.\n');
}

function notFound(req, res, extra) {
  const headers = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' };
  for (const [k, v] of extra) headers[k] = v;
  res.writeHead(404, headers);
  res.end(req.method === 'HEAD' ? undefined : 'The page could not be found.\n');
}

// ---------------------------------------------------------------- the server

function selfSignedCertificate() {
  const dir = mkdtempSync(join(tmpdir(), 'sc-dev-cert-'));
  try {
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '2',
      '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem'),
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
    ], { stdio: 'ignore' });
    return { key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function startServer({ port = Number(process.env.SC_PORT || 3443), hosts = ['127.0.0.1', '::1'], fakes = process.env.SC_FAKES === '1', log = console } = {}) {
  if (!existsSync(PUBLIC)) throw new Error('dev-server: SC_BUILT=1 serves dist/, and there is none: run `npm run build` first.');
  const config = loadVercelConfig();
  let control = null;
  if (fakes) {
    const { installFakes } = await import('./fakes.mjs');
    control = installFakes({ log, siteOrigin: () => `https://localhost:${port}` });
  }

  const handler = async (req, res) => {
    const started = Date.now();
    let url;
    try {
      url = new URL(req.url, `https://${req.headers.host || `localhost:${port}`}`);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const quiet = url.pathname.startsWith('/__');
    res.on('finish', () => {
      if (!quiet) log.info(`${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - started}ms`);
    });
    try {
      if (control && quiet && (await control.handle(req, res, url))) return;
      const extra = headersFor(config, url.pathname, url.searchParams);
      const moved = redirectFor(config, url);
      if (moved) {
        res.writeHead(moved.status, { ...Object.fromEntries(extra), location: moved.location });
        res.end();
        return;
      }
      if (url.pathname === '/_vercel/image') return sendImage(req, res, config, url, extra, (p) => (control ? control.fakes.blobFile(p) : null));
      const found = route(config, url);
      if (!found) return notFound(req, res, extra);
      if (found.target.kind === 'file') return sendFile(req, res, found.target.file, extra);
      const handler = await loadFunction(found.target.name);
      const call = () => handler.fetch(webRequest(req, found.url));
      const response = await (control && url.pathname === '/api/admin/today' ? control.fakes.atClock(call) : call());
      await sendWebResponse(res, response, extra, req.method);
    } catch (err) {
      log.error(`dev-server: ${req.method} ${url.pathname} failed:`, err?.code || err?.name || 'error');
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Something went wrong.\n');
    }
  };

  // Loopback only, on both 127.0.0.1 and ::1, since "localhost" can resolve to either.
  const tls = selfSignedCertificate();
  const servers = [];
  for (const [i, host] of hosts.entries()) {
    const server = createServer(tls, handler);
    server.keepAliveTimeout = KEEP_ALIVE_MS;
    server.headersTimeout = HEADERS_TIMEOUT_MS;
    try {
      await new Promise((ok, fail) => {
        server.once('error', fail);
        server.listen(port, host, ok);
      });
      servers.push(server);
    } catch (err) {
      if (i === 0) throw err; // the first address must work; ::1 may be missing on some machines
    }
  }
  const close = () => Promise.all(servers.map((s) => new Promise((ok) => s.close(ok))));
  return { servers, close, url: `https://localhost:${port}`, control };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadEnvFile(process.env.SC_ENV_FILE || join(ROOT, '.env.test'));
  const { url, control } = await startServer();
  console.log(`dev-server: ${url}${control ? ' (fakes on: Resend, PayPal and Blob are answered here; other outside hosts are refused)' : ''}`);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
}
