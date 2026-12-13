// Editor Mode's link check (step 16): POST /api/admin/site/check-links asks whether the https:// links a draft holds
// still answer, for the publish checklist. Server only. dns and fetch are passed in, so the tests never reach the
// network.
//
// The rules keep the check off anything that is not a public website:
//   - https on the default port only, no user name or password in the address;
//   - host names only: no IP address, no single-label name, nothing ending localhost, .local, .internal, .test,
//     .example or .invalid;
//   - every address the name resolves to (dns.lookup, all of them) must be public: no loopback, private, link-local,
//     shared (CGNAT), multicast, documentation, benchmarking or reserved range, IPv4 or IPv6, IPv4-mapped IPv6
//     included;
//   - each redirect (at most 3) is checked again by the same rules before it is followed.
// HEAD first, then GET when the site answers 405 or 501; a body is never read (it is cancelled as soon as the headers
// are in). 6 seconds per address, 5 at a time, the whole call at most 20 seconds. Nothing is kept and nothing is
// logged but codes and counts: never an address.
//
// The one gap the built-in fetch leaves: it looks the name up again when it connects, so a name whose answer changes
// between the two lookups (DNS rebinding) could still reach an address the first lookup did not show. The check only
// ever answers a state (ok, not found, server error, no such site, could not check), never a body or a header, and only
// to someone signed in to the portal.

import { isIP } from 'node:net';
import { lookup as dnsLookup } from 'node:dns/promises';

export const LINKS_MAX = 40; // distinct addresses in one call
export const LINKS_SENT_MAX = 200; // addresses in the request, repeats included
export const URL_MAX = 2048;
export const LINKS_BODY_BYTES = 96 * 1024;
export const PER_LINK_MS = 6000;
export const TOTAL_MS = 20_000;
export const AT_ONCE = 5;
export const MAX_REDIRECTS = 3;
export const USER_AGENT = 'SunsetCircuitLinkCheck/1.0';
export const STATES = Object.freeze(['ok', 'not_found', 'server_error', 'no_such_site', 'could_not_check']);
// The two hosts the test fakes answer (scripts/fakes.mjs), only while SC_FAKES=1: ok.links.example says 200,
// missing.links.example 404. Everywhere else .example is refused like any reserved name. Under the fakes no name is
// looked up at all: their fetch answers those two and fails for every other host, so a check is the same on every
// machine.
export const FAKE_LINK_HOSTS = Object.freeze(['ok.links.example', 'missing.links.example']);

const REFUSED_SUFFIXES = ['.local', '.internal', '.test', '.example', '.invalid'];

const fail = (status, code, message, field = null) => ({ ok: false, error: { status, code, message, field } });

// POST site/check-links: { urls }, 1 to 40 distinct https:// addresses (repeats are checked once).
export function readCheckLinks(body) {
  const urls = body?.urls;
  if (!Array.isArray(urls) || urls.length === 0) return fail(400, 'invalid_request', 'Send the links to check.', 'urls');
  if (urls.length > LINKS_SENT_MAX) return fail(400, 'too_many', `Check at most ${LINKS_MAX} links at a time.`, 'urls');
  const seen = new Set();
  for (const u of urls) {
    if (typeof u !== 'string' || !u || u.length > URL_MAX) return fail(400, 'invalid_request', 'Each link must be an address of at most 2,048 characters.', 'urls');
    if (!/^https:\/\//i.test(u) || !parse(u)) return fail(400, 'not_https', 'Only https:// addresses can be checked.', 'urls');
    seen.add(u);
  }
  if (seen.size > LINKS_MAX) return fail(400, 'too_many', `Check at most ${LINKS_MAX} links at a time.`, 'urls');
  return { ok: true, value: [...seen] };
}

function parse(s) {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- addresses

function ipv4Number(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

// [network, prefix length] of every IPv4 range that is not the public internet.
const V4_REFUSED = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // shared address space (CGNAT)
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (cloud metadata lives here)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay anycast (deprecated)
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, and the broadcast address
].map(([net, bits]) => [ipv4Number(net), bits]);

function inV4(n, [net, bits]) {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return ((n & mask) >>> 0) === net;
}

export function publicIpv4(ip) {
  const n = ipv4Number(ip);
  return n !== null && !V4_REFUSED.some((r) => inV4(n, r));
}

// Eight 16-bit groups, or null. An address with a zone (fe80::1%eth0) is never public, so it is not read.
function ipv6Groups(ip) {
  if (typeof ip !== 'string' || ip.includes('%') || isIP(ip) !== 6) return null;
  let s = ip.toLowerCase();
  let tail = [];
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (dotted) {
    const n = ipv4Number(dotted[1]);
    if (n === null) return null;
    tail = [n >>> 16, n & 0xffff];
    s = s.slice(0, -dotted[1].length);
    if (!s.endsWith('::')) s = s.slice(0, -1); // the ':' before the IPv4 part
  }
  const [head, rest] = s.includes('::') ? s.split('::') : [s, null];
  const a = head ? head.split(':').filter((x) => x !== '') : [];
  const b = rest ? rest.split(':').filter((x) => x !== '') : [];
  const missing = 8 - a.length - b.length - tail.length;
  if (rest === null && missing !== 0) return null;
  if (missing < 0) return null;
  const groups = [...a, ...Array(rest === null ? 0 : missing).fill('0'), ...b].map((h) => parseInt(h, 16));
  const all = [...groups, ...tail];
  return all.length === 8 && all.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? all : null;
}

const v4From = (hi, lo) => `${hi >>> 8}.${hi & 0xff}.${lo >>> 8}.${lo & 0xff}`;

// Only global unicast (2000::/3) is public, less the parts of it that are not; an IPv4-mapped address (::ffff:a.b.c.d)
// and the well-known NAT64 prefix (64:ff9b::/96) are judged by the IPv4 address inside them.
export function publicIpv6(ip) {
  const g = ipv6Groups(ip);
  if (!g) return false;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return publicIpv4(v4From(g[6], g[7]));
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return publicIpv4(v4From(g[6], g[7]));
  if (g[0] < 0x2000 || g[0] > 0x3fff) return false; // ::, ::1, ::/96, 100::/64, fc00::/7, fe80::/10, ff00::/8 and the rest
  if (g[0] === 0x2001 && g[1] < 0x0200) return false; // 2001::/23: Teredo, ORCHID, benchmarking and other protocol space
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if (g[0] === 0x2002) return false; // 6to4
  if (g[0] === 0x3fff && g[1] < 0x1000) return false; // 3fff::/20, documentation
  return true;
}

export function publicAddress(ip) {
  const v = isIP(String(ip ?? ''));
  if (v === 4) return publicIpv4(ip);
  if (v === 6) return publicIpv6(ip);
  return false;
}

// Why the address may not be checked at all, or null: the rules that need no lookup.
export function refusedUrl(u, { fakes = false } = {}) {
  if (!u || u.protocol !== 'https:') return 'not_https';
  if (u.port !== '') return 'port';
  if (u.username || u.password) return 'credentials';
  const host = u.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host) return 'no_host';
  if (host.startsWith('[') || isIP(host)) return 'ip_address';
  if (fakes && FAKE_LINK_HOSTS.includes(host)) return null;
  if (!host.includes('.')) return 'single_label';
  if (host.endsWith('localhost')) return 'reserved_name';
  if (REFUSED_SUFFIXES.some((s) => host.endsWith(s))) return 'reserved_name';
  return null;
}

// ---------------------------------------------------------------- checking

const NO_SUCH_SITE = new Set(['ENOTFOUND', 'ENODATA', 'EAI_NONAME', 'EAI_NODATA']);

// A signal that aborts after ms, on a timer that keeps the process running until it is cleared (AbortSignal.timeout's
// does not, so a check waiting on nothing else could be dropped).
function deadline(ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(new Error('timeout')), ms);
  return { signal: c.signal, clear: () => clearTimeout(t) };
}

function timedOut(signal) {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(new Error('timeout'));
    else signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true });
  });
}

// 'ok' or the reason the name may not be fetched: no_such_site, could_not_check.
async function resolves(host, dns, signal) {
  let found;
  try {
    found = await Promise.race([dns.lookup(host, { all: true, verbatim: true }), timedOut(signal)]);
  } catch (err) {
    return NO_SUCH_SITE.has(err?.code) ? 'no_such_site' : 'could_not_check';
  }
  const list = Array.isArray(found) ? found : found ? [found] : [];
  if (!list.length) return 'no_such_site';
  return list.every((a) => publicAddress(a?.address)) ? 'ok' : 'could_not_check';
}

function stateOf(status) {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 404 || status === 410) return 'not_found';
  if (status >= 500 && status < 600) return 'server_error';
  return 'could_not_check'; // 401, 403, 429 and anything else a person should look at
}

const drop = (res) => {
  try {
    res?.body?.cancel?.().catch?.(() => {});
  } catch {
    // nothing to read
  }
};

async function ask(fetchImpl, url, method, signal) {
  const res = await fetchImpl(url, { method, redirect: 'manual', signal, headers: { 'user-agent': USER_AGENT, accept: '*/*' } });
  drop(res);
  return res;
}

// One address: { url, state, status }, status being the last answer's HTTP status or null.
export async function checkOne(url, { dns = { lookup: dnsLookup }, fetch: fetchImpl = (...a) => globalThis.fetch(...a), fakes = false,
  perLinkMs = PER_LINK_MS, signal: outer } = {}) {
  const own = deadline(perLinkMs);
  const signal = outer ? AbortSignal.any([own.signal, outer]) : own.signal;
  let at = parse(url);
  let status = null;
  try {
    for (let hop = 0; ; hop++) {
      if (refusedUrl(at, { fakes })) return { url, state: 'could_not_check', status };
      // Under the test fakes nothing is looked up: the fakes answer the two hosts above and refuse every other one.
      if (!fakes) {
        const r = await resolves(at.hostname.toLowerCase().replace(/\.+$/, ''), dns, signal);
        if (r !== 'ok') return { url, state: r, status };
      }
      let res = await ask(fetchImpl, at.href, 'HEAD', signal);
      if (res.status === 405 || res.status === 501) res = await ask(fetchImpl, at.href, 'GET', signal);
      status = res.status;
      if (status >= 300 && status < 400) {
        const to = res.headers?.get?.('location');
        if (!to || hop >= MAX_REDIRECTS) return { url, state: 'ok', status };
        let next;
        try {
          next = new URL(to, at);
        } catch {
          return { url, state: 'could_not_check', status };
        }
        at = next;
        continue;
      }
      return { url, state: stateOf(status), status };
    }
  } catch (err) {
    const code = err?.cause?.code || err?.code;
    if (NO_SUCH_SITE.has(code)) return { url, state: 'no_such_site', status };
    return { url, state: 'could_not_check', status };
  } finally {
    own.clear();
  }
}

// Every address, 5 at a time, the whole call within 20 seconds: what is not done by then could not be checked.
// Answers the results in the order the addresses came.
export async function checkLinks(urls, { atOnce = AT_ONCE, totalMs = TOTAL_MS, ...opts } = {}) {
  const list = [...new Set(urls)];
  const results = new Array(list.length);
  const whole = deadline(totalMs);
  let next = 0;
  async function worker() {
    while (next < list.length) {
      const i = next++;
      results[i] = whole.signal.aborted ? { url: list[i], state: 'could_not_check', status: null } : await checkOne(list[i], { ...opts, signal: whole.signal });
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, worker));
  } finally {
    whole.clear();
  }
  return results;
}

// For the log: how many of each state, never an address. "ok 3, not_found 1".
export function countsOf(results) {
  const n = {};
  for (const r of results) n[r.state] = (n[r.state] || 0) + 1;
  return STATES.filter((s) => n[s]).map((s) => `${s} ${n[s]}`).join(', ') || 'none';
}
