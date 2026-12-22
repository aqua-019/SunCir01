// Step 19: the one way the browser calls the server. public/api.js's SCAPI.send, behind every SCAPI call and every
// SCADMIN call (public/admin/api.js), run here as the browser runs them: a fake fetch, and timers that record how long
// they were asked to wait. A GET that gets no answer, a 502, 503 or 504 is tried once more after one second; a POST
// never is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const API = readFileSync(new URL('../public/api.js', import.meta.url), 'utf8');
const ADMIN = readFileSync(new URL('../public/admin/api.js', import.meta.url), 'utf8');

// answers: what each fetch gets, in order: a number (a status, with a JSON body), 'down' (no answer), or an object
// { status, body, type, disposition } for anything else.
function browser(answers) {
  const calls = [], waits = [];
  const queue = answers.slice();
  function fetch(path, opt) {
    calls.push({ path, method: opt.method, body: opt.body, headers: opt.headers, credentials: opt.credentials, cache: opt.cache });
    const a = queue.length ? queue.shift() : 200;
    if (a === 'down') return Promise.reject(new TypeError('Failed to fetch'));
    const r = typeof a === 'number' ? { status: a, body: JSON.stringify({ n: calls.length }) } : a;
    const headers = { 'content-type': r.type || 'application/json', 'content-disposition': r.disposition || '' };
    return Promise.resolve({
      ok: r.status >= 200 && r.status < 300, status: r.status,
      headers: { get: (k) => headers[k.toLowerCase()] || null },
      json: () => Promise.resolve().then(() => JSON.parse(r.body)),
      text: () => Promise.resolve(r.body),
      blob: () => Promise.resolve({ size: r.body.length })
    });
  }
  const window = {
    fetch, AbortController,
    crypto: globalThis.crypto
  };
  const context = {
    window, fetch, AbortController, Promise, JSON, Uint8Array, Array,
    setTimeout(fn, ms) { waits.push(ms); if (ms <= 1000) queueMicrotask(fn); return waits.length; },
    clearTimeout() {}
  };
  context.window.setTimeout = context.setTimeout;
  vm.runInNewContext(API, context);
  vm.runInNewContext(ADMIN, context);
  return { SCAPI: window.SCAPI, SCADMIN: window.SCADMIN, calls, waits };
}

for (const status of ['down', 502, 503, 504]) {
  test(`a GET with ${status === 'down' ? 'no answer' : 'a ' + status} is tried once more, after one second`, async () => {
    const b = browser([status, 200]);
    const res = await b.SCAPI.getEvents();
    assert.equal(b.calls.length, 2);
    assert.deepEqual(b.calls.map((c) => c.method), ['GET', 'GET']);
    assert.ok(b.waits.includes(1000), 'one second between the two');
    assert.equal(res.ok, true);
    assert.equal(res.status, 200);
    assert.equal(res.data.n, 2, 'the answer is the second one');
  });
}

test('a GET is tried at most twice: a second failure is the answer', async () => {
  const b = browser([503, 'down', 200]);
  const res = await b.SCAPI.getResults();
  assert.equal(b.calls.length, 2);
  assert.equal(res.status, 0);
  assert.equal(res.ok, false);
  assert.equal(res.data, null);
});

test('a GET that gets an answer is not repeated: 200, 404 and 500 come back as they are', async () => {
  for (const status of [200, 404, 500, 501]) {
    const b = browser([status, 200]);
    const res = await b.SCAPI.getMedia();
    assert.equal(b.calls.length, 1, String(status));
    assert.equal(res.status, status);
    assert.ok(!b.waits.includes(1000), String(status));
  }
});

test('a POST is never repeated: no answer, 502, 503 and 504 come back as they are', async () => {
  for (const status of ['down', 502, 503, 504]) {
    const b = browser([status, 200]);
    const res = await b.SCAPI.register({ request_id: 'x' });
    assert.equal(b.calls.length, 1, String(status));
    assert.equal(b.calls[0].method, 'POST');
    assert.equal(res.status, status === 'down' ? 0 : status);
    assert.equal(b.SCAPI.outcome(res, 'registration'), 'retry', 'the caller decides, with the same request id');
    const p = browser([status, 200]);
    await p.SCAPI.payStart('t');
    assert.equal(p.calls.length, 1);
  }
});

test('one answer for no answer and one for an answer that is not JSON', async () => {
  const b = browser(['down', { status: 200, body: '<html>', type: 'text/html' }]);
  assert.deepEqual({ ...(await b.SCAPI.request('/api/message', { a: 1 })) }, { ok: false, status: 0, data: null });
  assert.deepEqual({ ...(await b.SCAPI.request('/api/message', { a: 1 })) }, { ok: true, status: 200, data: null });
});

test('each side keeps its waits: 15 s for the page, 45 s for PayPal, 20 s for the portal, 58 s for a batch, 30 s for links', async () => {
  const b = browser([200, 200, 200, 200, 200]);
  await b.SCAPI.getEvents();
  await b.SCAPI.payCapture('ORDER1');
  await b.SCADMIN.me();
  await b.SCADMIN.sendPasses('ev');
  await b.SCADMIN.siteCheckLinks(['https://example.com']);
  assert.deepEqual(b.waits, [15000, 45000, 20000, 58000, 30000]);
});

test('an event\'s own two lists name their event: its photos and its flyers (step 40)', async () => {
  const b = browser([200, 200, 200]);
  await b.SCADMIN.mediaPlace('flyers', 'jun15', ['a', 'b']);
  await b.SCADMIN.mediaPlace('event', 'jun15', ['a']);
  await b.SCADMIN.mediaPlace('home', 'jun15', ['a']);
  assert.deepEqual(b.calls.map((c) => c.body), ['{"list":"flyers","event":"jun15","ids":["a","b"]}', '{"list":"event","event":"jun15","ids":["a"]}', '{"list":"home","ids":["a"]}']);
});

test('the page and the portal send the same request: same headers, no-store, same-origin cookies, JSON bodies', async () => {
  const b = browser([200, 200, 200, 200]);
  await b.SCAPI.getEvents();
  await b.SCAPI.sendMessage({ kind: 'contact' });
  await b.SCADMIN.overview();
  await b.SCADMIN.setMessageStatus('m1', 'read');
  assert.deepEqual(b.calls.map((c) => [c.method, c.path]), [
    ['GET', '/api/events'], ['POST', '/api/message'], ['GET', '/api/admin/overview'], ['POST', '/api/admin/messages/status']]);
  for (const c of b.calls) {
    assert.equal(c.cache, 'no-store');
    assert.equal(c.credentials, 'same-origin');
    assert.equal(c.headers.accept, 'application/json');
  }
  assert.equal(b.calls[1].headers['content-type'], 'application/json');
  assert.equal(b.calls[1].body, '{"kind":"contact"}');
  assert.equal(b.calls[3].body, '{"id":"m1","status":"read"}');
  assert.equal(b.calls[0].body, undefined);
});

test('the portal: a download comes back as a file; one errorOf and one newId', async () => {
  const b = browser([{ status: 200, body: 'a,b\n', type: 'text/csv', disposition: 'attachment; filename="ev.csv"' }]);
  const res = await b.SCADMIN.exportCsv('ev');
  assert.equal(res.ok, true);
  assert.equal(res.file.name, 'ev.csv');
  assert.equal(b.calls[0].headers.accept, 'text/csv, application/json');
  assert.equal(b.SCADMIN.errorOf, b.SCAPI.errorOf);
  assert.equal(b.SCADMIN.newId, b.SCAPI.newId);
  assert.deepEqual({ ...b.SCAPI.errorOf(null) }, {});
  assert.deepEqual({ ...b.SCAPI.errorOf({ data: { error: { code: 'x' } } }) }, { code: 'x' });
  assert.match(b.SCAPI.newId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('the portal: signed out, GET me is tried, and the call is sent again only if me answers', async () => {
  const out = { status: 401, body: JSON.stringify({ error: { code: 'signed_out', message: 'Sign in again.' } }) };
  let b = browser([out, 200, 200]);
  let signedOut = 0;
  b.SCADMIN.onSignedOut(() => { signedOut += 1; });
  let res = await b.SCADMIN.setMessageStatus('m1', 'done');
  assert.deepEqual(b.calls.map((c) => [c.method, c.path]), [
    ['POST', '/api/admin/messages/status'], ['GET', '/api/admin/me'], ['POST', '/api/admin/messages/status']]);
  assert.equal(res.status, 200);
  assert.equal(signedOut, 0);

  b = browser([out, out]);
  b.SCADMIN.onSignedOut(() => { signedOut += 1; });
  res = await b.SCADMIN.setMessageStatus('m1', 'done');
  assert.equal(b.calls.length, 2, 'refused, so the POST is not sent again');
  assert.equal(res.status, 401);
  assert.equal(signedOut, 1);
});

test('Editor Mode reads the live version through SCAPI.send, as a visitor: no cookies', async () => {
  const src = readFileSync(new URL('../public/admin/editor-sheets.js', import.meta.url), 'utf8');
  assert.match(src, /SCAPI\.send\('GET', '\/', \{ read: 'text', credentials: 'omit' \}\)/);
  const b = browser([{ status: 200, body: '<meta name="sc-version" content="7">', type: 'text/html' }]);
  const res = await b.SCAPI.send('GET', '/', { read: 'text', credentials: 'omit' });
  assert.equal(res.data, '<meta name="sc-version" content="7">');
  assert.equal(b.calls[0].credentials, 'omit');
  assert.equal(b.calls[0].headers.accept, 'text/html');
});

test('nothing in public/ calls fetch but SCAPI.send; the one XMLHttpRequest is the upload to Vercel Blob', () => {
  const files = readdirSync(new URL('../public/', import.meta.url), { recursive: true })
    .filter((f) => f.endsWith('.js') && !f.startsWith('shared') && f !== 'api.js').map((f) => 'public/' + f);
  assert.ok(files.length >= 30, 'every browser file: ' + files.length);
  for (const f of files) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\bfetch\(/, f);
    assert.doesNotMatch(src, /sendBeacon|EventSource|WebSocket/, f);
    if (f !== 'public/admin/media.js') assert.doesNotMatch(src, /XMLHttpRequest/, f);
  }
  assert.equal((API.match(/\bfetch\(/g) || []).length, 1, 'one fetch, in once()');
});
