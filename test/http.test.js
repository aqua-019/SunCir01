import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJsonBody, errorResponse, MAX_BODY_BYTES } from '../lib/http.js';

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
