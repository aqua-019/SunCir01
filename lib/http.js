// Small helpers shared by the /api functions: JSON answers in one envelope, and a capped JSON body reader.

export const MAX_BODY_BYTES = 10 * 1024;

const NO_STORE = { 'cache-control': 'no-store' };

// What goes in a log line about a failure: a code, never a message that could quote what someone typed.
export function codeOf(err) {
  return String(err?.code || err?.name || 'error');
}

export function json(status, body, headers = {}) {
  return Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

// Every error answer has this shape: { error: { code, message, field } }. field is null when no one field is at fault.
export function errorResponse(status, code, message, field = null, headers = {}) {
  return json(status, { error: { code, message, field } }, headers);
}

// The public answers Vercel's CDN keeps (step 19): GET /api/results and GET /api/media. Browsers always ask again
// (max-age=0, must-revalidate); the CDN keeps the answer a minute, serves it up to five minutes more while it fetches
// a fresh one, and up to a day if the database cannot be reached. Each answer carries its tag, which the portal deletes
// at once after a change visitors would see (lib/site/purge.js). A request with any query string is never stored, so
// no one can fill the cache with copies.
export const PUBLIC_DATA_TAGS = Object.freeze({ results: 'results', media: 'media' });
export const PUBLIC_DATA_CACHE = Object.freeze({
  'cache-control': 'public, max-age=0, must-revalidate',
  'vercel-cdn-cache-control': 'public, max-age=60, stale-while-revalidate=300, stale-if-error=86400',
});
export function publicData(request, tag, body) {
  if (String(request.url).includes('?')) return json(200, body); // even a bare ?
  return json(200, body, { ...PUBLIC_DATA_CACHE, 'vercel-cache-tag': tag });
}

// Every answer that is not JSON goes through here too: a page, a CSV download, a plain-text refusal (step 19). The
// caller names its Cache-Control, always: an answer without one is a mistake, refused here, so nothing is ever cached
// by accident.
export function respond(status, body, headers) {
  if (!Object.keys(headers || {}).some((k) => k.toLowerCase() === 'cache-control')) throw new TypeError('respond: no cache-control');
  return new Response(body, { status, headers });
}

// A plain-text answer, never stored.
export function plain(status, text, headers = {}) {
  return respond(status, text, { 'content-type': 'text/plain; charset=utf-8', ...NO_STORE, ...headers });
}

// True for application/json, with or without parameters such as charset.
export function isJsonType(header) {
  if (!header) return false;
  return header.split(';')[0].trim().toLowerCase() === 'application/json';
}

// Reads a request body of at most `limit` bytes as UTF-8 text, whatever its type.
//   { ok: true, text }                      the body, exactly as sent
//   { ok: false, status, code, message }    413 too large, 400 not readable
// The size is checked on the bytes as they arrive, not only on Content-Length, which a client may leave out.
export async function readTextBody(request, limit = MAX_BODY_BYTES) {
  const tooLarge = { ok: false, status: 413, code: 'too_large', message: `The request is too large. The limit is ${limit} bytes.` };
  const declared = request.headers.get('content-length');
  if (declared !== null && Number(declared) > limit) return tooLarge;

  let bytes = new Uint8Array(0);
  if (request.body) {
    const reader = request.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => {});
        return tooLarge;
      }
      chunks.push(value);
    }
    bytes = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
      bytes.set(c, at);
      at += c.byteLength;
    }
  }

  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { ok: false, status: 400, code: 'bad_json', message: 'The request body is not valid JSON.' };
  }
}

// Reads a JSON request body of at most `limit` bytes.
//   { ok: true, value }                     the parsed body
//   { ok: false, status, code, message }    415 not JSON, 413 too large, 400 not readable
export async function readJsonBody(request, limit = MAX_BODY_BYTES) {
  if (!isJsonType(request.headers.get('content-type'))) {
    return { ok: false, status: 415, code: 'not_json', message: 'Send the request as JSON (Content-Type: application/json).' };
  }
  const body = await readTextBody(request, limit);
  if (!body.ok) return body;
  try {
    return { ok: true, value: JSON.parse(body.text) };
  } catch {
    return { ok: false, status: 400, code: 'bad_json', message: 'The request body is not valid JSON.' };
  }
}
