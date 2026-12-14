// Step 16: Editor Mode's link check (lib/site/links.js), with stand-ins for dns and the request, so nothing reaches the
// network: the refused hosts, every private range (IPv4, IPv6 and IPv4-mapped), redirects checked again, HEAD then
// GET, what each answer becomes, the time limits and the request's limits. Step 19: the request is node:https with
// the check's own lookup, so the address checked is the address connected to; shown with a stand-in that uses
// lookup as Node does, and with node:https itself against servers on this machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import {
  readCheckLinks, refusedUrl, publicAddress, checkOne, checkLinks, countsOf, checkedLookup, httpsAsk, LINKS_MAX, USER_AGENT, FAKE_LINK_HOSTS,
} from '../lib/site/links.js';

// A dns stand-in: names to addresses; anything else is not found.
function dnsOf(table, calls = []) {
  return {
    async lookup(name, opts) {
      calls.push([name, opts]);
      if (table[name] instanceof Error) throw table[name];
      const a = table[name];
      if (!a) throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' });
      return (Array.isArray(a) ? a : [a]).map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
    },
  };
}
// A node:https stand-in: it asks lookup as Node does (all: true: autoSelectFamily is on by default), connects only to
// what lookup answers (recorded in connected), then answers (url, method) with { status, location }, an Error, or
// 'never' (no answer until the request is aborted). Records every request, as fetchOf below does.
function requestOf(answer, calls = [], connected = []) {
  return (url, { method, signal, lookup, headers }) => new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    lookup(new URL(url).hostname, { all: true }, (err, list) => {
      if (err) return reject(err);
      calls.push({ url, method, redirect: 'manual', ua: headers['user-agent'] });
      connected.push(...list.map((a) => a.address));
      Promise.resolve(answer(url, method)).then((a) => {
        if (a === 'never') return;
        if (a instanceof Error) return reject(a);
        resolve({ status: a.status, headers: new Headers(a.location ? { location: a.location } : {}) });
      });
    });
  });
}
// A fetch stand-in, for the test fakes (SC_FAKES=1), which still answer through fetch: (url, method) to
// { status, location } or an Error; records every call.
function fetchOf(answer, calls = []) {
  return async (url, init) => {
    calls.push({ url, method: init.method, redirect: init.redirect, ua: init.headers['user-agent'] });
    const a = answer(url, init.method);
    if (a instanceof Error) throw a;
    const headers = new Headers(a.location ? { location: a.location } : {});
    let cancelled = false;
    return { status: a.status, headers, body: { cancel: async () => { cancelled = true; } }, get cancelled() { return cancelled; } };
  };
}
const PUBLIC = { 'example.com': '93.184.215.14', 'www.example.org': ['2606:2800:21f:cb07:6820:80da:af6b:8b2c', '93.184.215.14'], 'other.example.net': '151.101.1.69' };

test('the request: 1 to 40 distinct https:// addresses, repeats checked once', () => {
  assert.equal(readCheckLinks({}).error.code, 'invalid_request');
  assert.equal(readCheckLinks({ urls: [] }).error.code, 'invalid_request');
  assert.equal(readCheckLinks({ urls: 'https://example.com/' }).error.code, 'invalid_request');
  assert.equal(readCheckLinks({ urls: [42] }).error.code, 'invalid_request');
  assert.equal(readCheckLinks({ urls: ['http://example.com/'] }).error.code, 'not_https');
  assert.equal(readCheckLinks({ urls: ['javascript:alert(1)'] }).error.code, 'not_https');
  assert.equal(readCheckLinks({ urls: ['https://'] }).error.code, 'not_https');
  assert.equal(readCheckLinks({ urls: [`https://example.com/${'a'.repeat(2100)}`] }).error.code, 'invalid_request');
  const forty = Array.from({ length: LINKS_MAX }, (_, i) => `https://e${i}.example.com/`);
  assert.equal(readCheckLinks({ urls: forty }).value.length, 40);
  const r = readCheckLinks({ urls: [...forty, `https://e41.example.com/`] });
  assert.equal(r.error.code, 'too_many');
  assert.equal(r.error.status, 400);
  assert.equal(r.error.field, 'urls');
  assert.deepEqual(readCheckLinks({ urls: ['https://a.com/', 'https://a.com/', 'https://b.com/'] }).value, ['https://a.com/', 'https://b.com/']);
  // Repeats are allowed in the request, up to a point: 40 distinct is what counts.
  assert.equal(readCheckLinks({ urls: [...forty, ...forty] }).value.length, 40);
});

test('refused before any lookup: IP addresses, other ports, single labels and reserved names', () => {
  const r = (u, o) => refusedUrl(new URL(u), o);
  for (const u of ['https://127.0.0.1/', 'https://10.0.0.1/', 'https://169.254.169.254/latest/', 'https://0x7f000001/', 'https://2130706433/',
    'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://[fe80::1]/', 'https://8.8.8.8/']) assert.equal(r(u), 'ip_address', u);
  assert.equal(r('https://example.com:8443/'), 'port');
  assert.equal(r('https://example.com:443/'), null); // the default port, as the address normalises it
  assert.equal(r('https://user:pw@example.com/'), 'credentials');
  for (const u of ['https://localhost/', 'https://intranet/', 'https://printer./']) assert.equal(r(u), 'single_label', u);
  for (const u of ['https://a.localhost/', 'https://my.localhost./', 'https://nas.local/', 'https://db.internal/', 'https://x.test/',
    'https://site.example/', 'https://no.invalid/', 'https://ok.links.example/']) assert.equal(r(u), 'reserved_name', u);
  assert.equal(r('https://example.com./'), null);
  // The fakes' two hosts pass only while SC_FAKES is on; any other .example name never does.
  for (const h of FAKE_LINK_HOSTS) assert.equal(r(`https://${h}/x`, { fakes: true }), null);
  assert.equal(r('https://other.links.example/', { fakes: true }), 'reserved_name');
});

test('every private, shared, reserved and special range is refused, IPv4, IPv6 and IPv4-mapped', () => {
  const refused = ['0.0.0.0', '0.1.2.3', '10.0.0.1', '10.255.255.255', '100.64.0.1', '100.127.255.254', '127.0.0.1', '127.8.8.8',
    '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.0.0.8', '192.0.2.1', '192.88.99.1', '192.168.0.1', '198.18.0.1',
    '198.19.255.255', '198.51.100.7', '203.0.113.9', '224.0.0.1', '239.255.255.250', '240.0.0.1', '255.255.255.255',
    '::', '::1', '::127.0.0.1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:169.254.169.254', '::ffff:7f00:1', '0:0:0:0:0:ffff:c0a8:0101',
    '64:ff9b::a00:1', '64:ff9b::192.168.1.1', '100::1', 'fc00::1', 'fd00:ec2::254', 'fe80::1', 'fe80::1%eth0', 'fec0::1', 'ff02::1',
    '2001::1', '2001:10::1', '2001:db8::1', '2002:c0a8:101::1', '3fff::1', 'not an address', ''];
  for (const ip of refused) assert.equal(publicAddress(ip), false, ip);
  const allowed = ['1.1.1.1', '8.8.8.8', '93.184.215.14', '100.63.255.255', '100.128.0.1', '172.15.255.255', '172.32.0.1', '198.20.0.1',
    '223.255.255.255', '::ffff:8.8.8.8', '64:ff9b::8.8.8.8', '2606:4700:4700::1111', '2a00:1450:4001:80b::200e', '2001:4860::8888'];
  for (const ip of allowed) assert.equal(publicAddress(ip), true, ip);
});

test('a name with any address that is not public could not be checked, and nothing is fetched', async () => {
  const calls = [];
  const request = requestOf(() => ({ status: 200 }), calls);
  const dns = dnsOf({ 'mixed.example.com': ['93.184.215.14', '10.0.0.5'], 'meta.example.com': '169.254.169.254', 'v6.example.com': ['::1'],
    'mapped.example.com': ['::ffff:127.0.0.1'] });
  for (const host of ['mixed.example.com', 'meta.example.com', 'v6.example.com', 'mapped.example.com']) {
    assert.deepEqual(await checkOne(`https://${host}/`, { dns, request }), { url: `https://${host}/`, state: 'could_not_check', status: null }, host);
  }
  assert.equal(calls.length, 0);
});

test('HEAD first, with a plain user agent and redirects by hand; GET only when HEAD is not allowed', async () => {
  const calls = [];
  const request = requestOf((url, method) => (method === 'HEAD' ? { status: 405 } : { status: 200 }), calls);
  const dnsCalls = [];
  const r = await checkOne('https://example.com/page', { dns: dnsOf(PUBLIC, dnsCalls), request });
  assert.deepEqual(r, { url: 'https://example.com/page', state: 'ok', status: 200 });
  assert.deepEqual(calls.map((c) => c.method), ['HEAD', 'GET']);
  assert.ok(calls.every((c) => c.redirect === 'manual' && c.ua === USER_AGENT));
  assert.deepEqual(dnsCalls[0], ['example.com', { all: true, verbatim: true }]);
  const twice = [];
  await checkOne('https://example.com/', { dns: dnsOf(PUBLIC), request: requestOf((u, m) => (m === 'HEAD' ? { status: 501 } : { status: 404 }), twice) });
  assert.deepEqual(twice.map((c) => c.method), ['HEAD', 'GET']);
  const once = [];
  await checkOne('https://example.com/', { dns: dnsOf(PUBLIC), request: requestOf(() => ({ status: 200 }), once) });
  assert.deepEqual(once.map((c) => c.method), ['HEAD']);
});

test('what each answer becomes', async () => {
  const dns = dnsOf(PUBLIC);
  const of = async (status) => (await checkOne('https://example.com/', { dns, request: requestOf(() => ({ status })) })).state;
  assert.equal(await of(200), 'ok');
  assert.equal(await of(204), 'ok');
  assert.equal(await of(404), 'not_found');
  assert.equal(await of(410), 'not_found');
  assert.equal(await of(500), 'server_error');
  assert.equal(await of(503), 'server_error');
  for (const s of [401, 403, 429, 400, 418]) assert.equal(await of(s), 'could_not_check', String(s));
  // The status is answered too.
  assert.deepEqual(await checkOne('https://example.com/', { dns, request: requestOf(() => ({ status: 410 })) }), { url: 'https://example.com/', state: 'not_found', status: 410 });
});

test('no such site, a refused connection, a timeout', async () => {
  assert.equal((await checkOne('https://gone.example.com/', { dns: dnsOf(PUBLIC), request: requestOf(() => ({ status: 200 })) })).state, 'no_such_site');
  const nodata = dnsOf({ 'empty.example.com': Object.assign(new Error('no data'), { code: 'ENODATA' }) });
  assert.equal((await checkOne('https://empty.example.com/', { dns: nodata, request: requestOf(() => ({ status: 200 })) })).state, 'no_such_site');
  const again = dnsOf({ 'slow.example.com': Object.assign(new Error('try again'), { code: 'EAI_AGAIN' }) });
  assert.equal((await checkOne('https://slow.example.com/', { dns: again, request: requestOf(() => ({ status: 200 })) })).state, 'could_not_check');
  const refused = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
  assert.equal((await checkOne('https://example.com/', { dns: dnsOf(PUBLIC), request: requestOf(() => refused) })).state, 'could_not_check');
  // Every address autoSelectFamily tried failed: one AggregateError, judged by the codes inside it.
  const all = new AggregateError([Object.assign(new Error('a'), { code: 'ECONNREFUSED' })], 'every attempt failed');
  assert.equal((await checkOne('https://example.com/', { dns: dnsOf(PUBLIC), request: requestOf(() => all) })).state, 'could_not_check');
  // A site that never answers: the per-address limit ends it.
  const started = Date.now();
  const r = await checkOne('https://example.com/', { dns: dnsOf(PUBLIC), request: requestOf(() => 'never'), perLinkMs: 50 });
  assert.equal(r.state, 'could_not_check');
  assert.ok(Date.now() - started < 2000);
  // A lookup that never answers is ended the same way.
  const hang = { lookup: () => new Promise(() => {}) };
  assert.equal((await checkOne('https://example.com/', { dns: hang, request: requestOf(() => ({ status: 200 })), perLinkMs: 50 })).state, 'could_not_check');
});

test('redirects: each is checked again, at most 3 are followed, and a redirect to a refused host is not', async () => {
  const dns = dnsOf({ ...PUBLIC, 'inside.example.com': '10.1.2.3' });
  const hops = { 'https://example.com/a': '/b', 'https://example.com/b': 'https://www.example.org/c', 'https://www.example.org/c': 'https://other.example.net/d' };
  const calls = [];
  const request = requestOf((url) => (hops[url] ? { status: 301, location: hops[url] } : { status: 200 }), calls);
  assert.deepEqual(await checkOne('https://example.com/a', { dns, request }), { url: 'https://example.com/a', state: 'ok', status: 200 });
  assert.deepEqual(calls.map((c) => c.url), ['https://example.com/a', 'https://example.com/b', 'https://www.example.org/c', 'https://other.example.net/d']);
  // A fourth redirect is not followed: a working redirect is ok.
  const loop = [];
  const r = await checkOne('https://example.com/x', { dns, request: requestOf(() => ({ status: 302, location: 'https://example.com/x' }), loop) });
  assert.deepEqual(r, { url: 'https://example.com/x', state: 'ok', status: 302 });
  assert.equal(loop.length, 4);
  // To a refused host, to a private address, to http: not followed.
  for (const to of ['https://127.0.0.1/', 'https://localhost/', 'https://inside.example.com/', 'http://example.com/', 'https://example.com:8080/', 'https://[::1]/']) {
    const seen = [];
    const res = await checkOne('https://example.com/r', { dns, request: requestOf((url) => (url === 'https://example.com/r' ? { status: 307, location: to } : { status: 200 }), seen) });
    assert.deepEqual(res, { url: 'https://example.com/r', state: 'could_not_check', status: 307 }, to);
    assert.equal(seen.length, 1, to);
  }
});

test('the bodies are never read: node:https drops each answer as it arrives; under the fakes, fetch\'s is cancelled', async () => {
  const src = readFileSync(new URL('../lib/site/links.js', import.meta.url), 'utf8');
  assert.match(src, /\(res\) => \{\n\s+const h = res\.headers;\n\s+res\.destroy\(\);\n\s+resolve\(/, 'httpsAsk destroys the answer before resolving');
  assert.match(src, /agent: false/, 'its own agent: no connection reused');
  const answers = [];
  const fetch = async () => {
    const a = { status: 200, headers: new Headers(), cancelled: false, body: { cancel: async () => { a.cancelled = true; } } };
    answers.push(a);
    return a;
  };
  await checkOne('https://ok.links.example/', { dns: dnsOf({}), fetch, fakes: true });
  assert.ok(answers.length === 1 && answers[0].cancelled);
});

test('checkLinks: five at a time, in the order sent, and the whole call within its limit', async () => {
  let running = 0;
  let most = 0;
  const request = requestOf(async (url) => {
    running++;
    most = Math.max(most, running);
    await new Promise((r) => setTimeout(r, 5));
    running--;
    return { status: url.includes('missing') ? 404 : 200 };
  });
  const urls = Array.from({ length: 12 }, (_, i) => (i === 3 ? 'https://example.com/missing' : `https://example.com/${i}`));
  const results = await checkLinks(urls, { dns: dnsOf(PUBLIC), request });
  assert.equal(most, 5);
  assert.deepEqual(results.map((r) => r.url), urls);
  assert.equal(results[3].state, 'not_found');
  assert.equal(countsOf(results), 'ok 11, not_found 1');
  // The whole call: what is not done when time runs out could not be checked.
  const slow = requestOf(() => new Promise((resolve) => setTimeout(() => resolve({ status: 200 }), 1000)));
  const started = Date.now();
  const late = await checkLinks(urls, { dns: dnsOf(PUBLIC), request: slow, totalMs: 60, atOnce: 2 });
  assert.ok(Date.now() - started < 900);
  assert.ok(late.every((r) => r.state === 'could_not_check'));
});

test('the fakes: the two .example hosts pass only while SC_FAKES is on, and nothing is looked up then', async () => {
  const dnsCalls = [];
  const fetch = fetchOf((url) => ({ status: url.startsWith('https://missing.links.example') ? 404 : 200 }));
  assert.equal((await checkOne('https://ok.links.example/', { dns: dnsOf({}, dnsCalls), fetch, fakes: true })).state, 'ok');
  assert.equal((await checkOne('https://missing.links.example/x', { dns: dnsOf({}, dnsCalls), fetch, fakes: true })).state, 'not_found');
  // Any other host goes to the fakes' fetch, which refuses it as a network failure: could not check.
  const refused = fetchOf(() => new TypeError('fetch failed: not reachable while the test fakes are on'));
  assert.equal((await checkOne('https://sunset-circuit.com/podcast', { dns: dnsOf({}, dnsCalls), fetch: refused, fakes: true })).state, 'could_not_check');
  // The rules still hold: an IP address or a reserved name is refused before anything is sent.
  assert.equal((await checkOne('https://127.0.0.1/', { dns: dnsOf({}, dnsCalls), fetch, fakes: true })).state, 'could_not_check');
  assert.equal(dnsCalls.length, 0);
  assert.equal((await checkOne('https://ok.links.example/', { dns: dnsOf({}), fetch })).state, 'could_not_check');
});

// ---------------------------------------------------------------- step 19: the address checked is the address connected to

test('the lookup: every address checked, answered in the form Node asks for, refused when any is not public', async () => {
  const lookup = checkedLookup(dnsOf(PUBLIC));
  const ask = (host, opts) => new Promise((resolve) => lookup(host, opts, (...a) => resolve(a)));
  assert.deepEqual(await ask('www.example.org', { all: true }), [null, [
    { address: '2606:2800:21f:cb07:6820:80da:af6b:8b2c', family: 6 }, { address: '93.184.215.14', family: 4 }]]);
  assert.deepEqual(await ask('example.com', {}), [null, '93.184.215.14', 4]);
  const bad = checkedLookup(dnsOf({ 'mixed.example.com': ['93.184.215.14', '10.0.0.5'] }));
  const [err, list] = await new Promise((resolve) => bad('mixed.example.com', { all: true }, (...a) => resolve(a)));
  assert.equal(err.code, 'not_public');
  assert.equal(list, undefined, 'not even the public one is handed over');
  const [none] = await ask('gone.example.com', { all: true });
  assert.equal(none.code, 'ENOTFOUND');
});

test('a name that answers a public address, then a private one: the private one is never connected to', async () => {
  // The DNS rebinding case: the first answer is public, every later one private.
  let n = 0;
  const calls = [];
  const flip = { async lookup(name, opts) { calls.push(name); n++; return [{ address: n === 1 ? '93.184.215.14' : '10.0.0.5', family: 4 }]; } };
  const connected = [];
  const sent = [];
  const r = await checkOne('https://example.com/', { dns: flip, request: requestOf(() => ({ status: 200 }), sent, connected) });
  assert.deepEqual(r, { url: 'https://example.com/', state: 'ok', status: 200 });
  assert.deepEqual(connected, ['93.184.215.14'], 'connected to the address that was checked');
  assert.equal(calls.length, 1, 'one lookup per connection: none to check and another to connect');
  // A second request to the same name (a redirect back to it) is looked up again, and refused: nothing is connected.
  n = 0;
  connected.length = 0;
  const hop = await checkOne('https://example.com/a', { dns: flip, request: requestOf((url) => (url.endsWith('/a') ? { status: 301, location: '/b' } : { status: 200 }), [], connected) });
  assert.deepEqual(hop, { url: 'https://example.com/a', state: 'could_not_check', status: 301 });
  assert.deepEqual(connected, ['93.184.215.14']);
});

// node:https itself, against two servers on this machine. The test lookup lets 127.0.0.1 through as if it were public
// and refuses 127.0.0.2 as private; nothing leaves the machine and no TLS handshake has to finish: a connection
// arriving is what is counted.
async function listener(host) {
  const seen = [];
  const srv = createServer((socket) => { seen.push(socket.remoteAddress); socket.destroy(); });
  await new Promise((r) => srv.listen({ port: 0, host }, r));
  return { srv, seen, port: srv.address().port };
}

test('node:https connects only where the lookup says, and nowhere when it refuses', async () => {
  const a = await listener('127.0.0.1');
  const b = await listener('127.0.0.2').catch(() => null); // 127.0.0.2 is loopback on Linux; on macOS it may not be
  try {
    const allowed = (ip) => ip === '127.0.0.1';
    let n = 0;
    const calls = [];
    const flip = { async lookup(name) { calls.push(name); n++; return [{ address: n === 1 ? '127.0.0.1' : '127.0.0.2', family: 4 }]; } };
    const signal = AbortSignal.timeout(3000);
    const go = (port) => httpsAsk(`https://links.check.invalid:${port}/`, { method: 'HEAD', signal, lookup: checkedLookup(flip, { allowed }), headers: { 'user-agent': USER_AGENT } })
      .then(() => 'answered', (err) => err.code || err.name);
    await go(a.port);
    assert.equal(calls.length, 1, 'node:https asked the check\'s lookup, once');
    for (let i = 0; i < 50 && a.seen.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(a.seen.length, 1, 'the connection went to the address the lookup checked and handed over');
    if (b) {
      const second = await go(b.port);
      assert.equal(second, 'not_public', 'the second answer, private, is refused');
      await new Promise((r) => setTimeout(r, 50));
      assert.equal(b.seen.length, 0, 'and nothing connects to it');
    }
  } finally {
    a.srv.close();
    b?.srv.close();
  }
});
