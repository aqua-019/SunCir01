import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { readJsonBody, errorResponse, respond, plain, json, MAX_BODY_BYTES } from '../lib/http.js';
import health from '../api/health.js';

const req = (body, headers = { 'content-type': 'application/json' }) =>
  new Request('http://localhost/api/register', { method: 'POST', headers, body, duplex: 'half' });

test('reads a JSON body', async () => {
  const r = await readJsonBody(req('{"a":1}'));
  assert.deepEqual(r, { ok: true, value: { a: 1 } });
  const r2 = await readJsonBody(req('{"a":1}', { 'content-type': 'Application/JSON; charset=utf-8' }));
  assert.equal(r2.ok, true);
});

test('refuses anything that is not JSON with 415', async () => {
  for (const type of [null, 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/jsonp']) {
    const r = await readJsonBody(req('{}', type ? { 'content-type': type } : {}));
    assert.equal(r.status, 415, String(type));
    assert.equal(r.code, 'not_json');
  }
});

test('refuses unreadable JSON with 400', async () => {
  for (const b of ['', '{', 'undefined', new Uint8Array([0x7b, 0xff, 0x7d])]) {
    const r = await readJsonBody(req(b));
    assert.equal(r.status, 400);
    assert.equal(r.code, 'bad_json');
  }
});

test('the 10 KB limit holds on the bytes, with or without Content-Length', async () => {
  const pad = (n) => JSON.stringify({ x: 'a'.repeat(n - 8) });
  assert.equal(pad(MAX_BODY_BYTES).length, MAX_BODY_BYTES);
  assert.equal((await readJsonBody(req(pad(MAX_BODY_BYTES)))).ok, true);
  assert.equal((await readJsonBody(req(pad(MAX_BODY_BYTES + 1)))).status, 413);

  const declared = req('{}', { 'content-type': 'application/json', 'content-length': String(MAX_BODY_BYTES + 1) });
  assert.equal((await readJsonBody(declared)).status, 413);

  // a streamed body with no Content-Length is cut off once it passes the limit
  const big = new TextEncoder().encode(pad(MAX_BODY_BYTES * 3));
  const stream = new ReadableStream({
    start(c) {
      for (let i = 0; i < big.length; i += 1000) c.enqueue(big.slice(i, i + 1000));
      c.close();
    },
  });
  const streamed = await readJsonBody(req(stream));
  assert.equal(streamed.status, 413);
  assert.equal(streamed.code, 'too_large');
});

test('error answers share one envelope and are not cached', async () => {
  const res = errorResponse(409, 'event_full', 'This event is full.');
  assert.equal(res.status, 409);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { error: { code: 'event_full', message: 'This event is full.', field: null } });
});

// Step 19: every answer from every function goes through lib/http.js, with its Cache-Control named.
test('respond names its Cache-Control or refuses; plain and json are never stored', async () => {
  assert.throws(() => respond(200, 'x', { 'content-type': 'text/plain' }), /no cache-control/);
  assert.equal(respond(200, 'x', { 'Cache-Control': 'public, max-age=0' }).headers.get('cache-control'), 'public, max-age=0');
  const p = plain(405, 'Method not allowed.', { allow: 'GET' });
  assert.equal(p.status, 405);
  assert.equal(p.headers.get('cache-control'), 'no-store');
  assert.equal(p.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.equal(await p.text(), 'Method not allowed.');
  assert.equal(json(200, {}).headers.get('cache-control'), 'no-store');
});

test('no function builds an answer of its own: api/ and lib/ answer only through lib/http.js', () => {
  const files = [];
  for (const dir of ['api', 'lib']) {
    for (const f of readdirSync(new URL('../' + dir + '/', import.meta.url), { recursive: true })) {
      if (f.endsWith('.js')) files.push(dir + '/' + f);
    }
  }
  assert.ok(files.length > 40);
  for (const f of files) {
    if (f === 'lib/http.js') continue;
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /new Response\(|Response\.(json|redirect)\(/, f);
    assert.doesNotMatch(src, /json\([45]\d\d, \{ error: \{ code: '[a-z_]+', message: [^}]*\} \}\)/, f + ': an error alone is errorResponse');
  }
});

test('/api/health: a wrong method and a database that cannot be reached answer in the one error envelope', async () => {
  const res = await health.fetch(new Request('https://x.test/api/health', { method: 'POST' }));
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { error: { code: 'method_not_allowed', message: 'Use GET.', field: null } });
  const src = readFileSync(new URL('../api/health.js', import.meta.url), 'utf8');
  assert.match(src, /errorResponse\(500, 'database_unreachable', 'The database cannot be reached\.'\)/);
  assert.match(src, /console\.error\('health: database check failed:', codeOf\(err\)\)/, 'a code in the log, never a message');
});
