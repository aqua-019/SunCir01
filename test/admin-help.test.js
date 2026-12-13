// Step 16's two portal routes, end to end through handleAdmin with no network and no database: GET site/state (where the
// draft and the published version stand, with names and no documents) and POST site/check-links (its limits, its rate
// limit and its log). The link check itself is a stand-in here; lib/site/links.js is tested in site-links.test.js, and
// the store's read against Postgres in test/db/site.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAdmin } from '../lib/admin/router.js';
import { ROUTES, LINKS_RATE_MESSAGE } from '../lib/admin/routes.js';
import { ACCESS_COOKIE } from '../lib/admin/cookies.js';
import { readClaims } from '../lib/admin/session.js';
import { RATE_LIMITS } from '../lib/ratelimit.js';
import { siteStateOf } from '../lib/site/versions.js';
import { LINKS_BODY_BYTES } from '../lib/site/links.js';

const SITE = 'https://suncirc-git-step-16-help.vercel.app';
const START = Date.parse('2026-12-13T17:00:00Z');
let ids = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function world({ check } = {}) {
  const users = new Map();
  const staff = [];
  const lines = [];
  const say = (...a) => lines.push(a.map(String).join(' '));
  const hits = new Map();
  const checked = [];
  const state = { versions: [], fail: null };
  const auth = {
    async getUser(token) {
      const c = readClaims(token);
      const u = c && users.get(c.sub);
      return u ? { ok: true, user: { id: u.id, email: u.email } } : { ok: false, error: { kind: 'rejected', code: 'bad_jwt', status: 403 } };
    },
    async refresh() { return { ok: false, error: { kind: 'rejected', code: 'refresh_token_not_found', status: 400 } }; },
    async signOut() { return { ok: true }; },
  };
  const store = {
    async staffByUserId(userId) { const s = staff.find((x) => x.user_id === userId); return s ? { ...s } : null; },
    async seen() {},
    async siteState() {
      if (state.fail) throw state.fail;
      return { versions: structuredClone(state.versions), staff: staff.map((s) => ({ id: s.id, display_name: s.display_name })) };
    },
  };
  const deps = {
    auth, store, env: {}, log: { info: say, warn: say, error: say }, now: () => START, pick: undefined,
    limit: async () => ({ ok: true }),
    limitFor: async (route, subject) => {
      const key = `${route}|${subject}`;
      const n = (hits.get(key) || 0) + 1;
      hits.set(key, n);
      return n > RATE_LIMITS[route].max ? { ok: false, retryAfter: 600 } : { ok: true };
    },
    checkLinks: check || (async (urls) => { checked.push(urls); return urls.map((url) => ({ url, state: url.includes('missing') ? 'not_found' : 'ok', status: url.includes('missing') ? 404 : 200 })); }),
  };
  const person = (email, name, role) => {
    const u = { id: uuid(), email };
    users.set(u.id, u);
    const row = { id: uuid(), user_id: u.id, email, display_name: name, role, active: true, must_change_password: false, last_seen_at: null };
    staff.push(row);
    return { row, token: `h.${b64({ sub: u.id, sid: 's', exp: Math.floor(START / 1000) + 86400 })}.sig` };
  };
  const owner = person('owner@example.com', 'Morgan Tidewell', 'owner');
  const staffer = person('staff@example.com', 'Jo Sandling', 'staff');
  async function call(method, route, { body, as = 'owner', text } = {}) {
    const h = new Headers();
    if (as) h.set('cookie', `${ACCESS_COOKIE}=${encodeURIComponent((as === 'owner' ? owner : staffer).token)}`);
    if (method === 'POST') { h.set('origin', SITE); h.set('content-type', 'application/json'); }
    const res = await handleAdmin(new Request(`${SITE}/api/admin?route=${route}`, { method, headers: h, body: method === 'POST' ? (text ?? JSON.stringify(body ?? {})) : undefined }), deps);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const data = JSON.parse(await res.text());
    return { status: res.status, data, code: data?.error?.code, message: data?.error?.message, headers: res.headers };
  }
  return { owner: owner.row, staffer: staffer.row, state, lines, checked, call };
}

test('the two routes are for owners and staff, signed in; only site/check-links reads a larger body', async () => {
  assert.deepEqual(ROUTES['GET site/state'].roles, ['owner', 'staff']);
  assert.deepEqual(ROUTES['POST site/check-links'].roles, ['owner', 'staff']);
  assert.equal(ROUTES['GET site/state'].access, 'signed_in');
  assert.equal(ROUTES['POST site/check-links'].maxBody, LINKS_BODY_BYTES);
  const w = world();
  assert.equal((await w.call('GET', 'site/state', { as: null })).code, 'signed_out');
  assert.equal((await w.call('POST', 'site/check-links', { as: null, body: { urls: ['https://example.com/'] } })).code, 'signed_out');
  assert.equal(w.checked.length, 0);
});

test('site/state: the draft, the published version and the last discarded draft, with names, never documents', async () => {
  const w = world();
  assert.deepEqual((await w.call('GET', 'site/state')).data, { ok: true, draft: null, published: null, discarded: null });
  w.state.versions = [
    { id: 'a1', number: 6, status: 'published', updated_at: '2026-12-13T16:00:00Z', updated_by: w.staffer.id, published_at: '2026-12-13T17:05:00Z', published_by: w.staffer.id, doc: { secret: 1 } },
    { id: 'a2', number: 7, status: 'draft', updated_at: '2026-12-13T17:04:00Z', updated_by: w.owner.id, published_at: null, published_by: null },
    { id: 'a0', number: 5, status: 'archived', updated_at: '2026-12-13T17:06:00Z', updated_by: w.staffer.id, published_at: null, published_by: null },
  ];
  const asOwner = await w.call('GET', 'site/state');
  assert.equal(asOwner.status, 200);
  assert.deepEqual(asOwner.data, {
    ok: true,
    draft: { id: 'a2', number: 7, updated_at: '2026-12-13T17:04:00Z', updated_by: 'Morgan Tidewell', updated_by_you: true },
    published: { id: 'a1', number: 6, published_at: '2026-12-13T17:05:00Z', published_by: 'Jo Sandling', published_by_you: false },
    discarded: { id: 'a0', number: 5, discarded_at: '2026-12-13T17:06:00Z', discarded_by: 'Jo Sandling', discarded_by_you: false },
  });
  assert.ok(!JSON.stringify(asOwner.data).includes('secret'));
  // The same state as the staff member: "you" follows the person asking.
  const asStaff = await w.call('GET', 'site/state', { as: 'staff' });
  assert.equal(asStaff.data.draft.updated_by_you, false);
  assert.equal(asStaff.data.published.published_by_you, true);
  assert.equal(asStaff.data.discarded.discarded_by_you, true);
  // Someone no longer on the team: no name, and never "you".
  assert.deepEqual(siteStateOf({ versions: [{ id: 'x', number: 1, status: 'draft', updated_at: 't', updated_by: null }], staff: [] }, null).draft,
    { id: 'x', number: 1, updated_at: 't', updated_by: null, updated_by_you: false });
  // The database out of reach: a plain 500, and a code in the log.
  w.state.fail = Object.assign(new Error('boom'), { code: 'ECONNRESET' });
  const down = await w.call('GET', 'site/state');
  assert.equal(down.status, 500);
});

test('site/check-links: the request is read first, then checked; the answer says each state and status', async () => {
  const w = world();
  const r = await w.call('POST', 'site/check-links', { as: 'staff', body: { urls: ['https://ok.example.com/', 'https://missing.example.com/x', 'https://ok.example.com/'] } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.results, [
    { url: 'https://ok.example.com/', state: 'ok', status: 200 },
    { url: 'https://missing.example.com/x', state: 'not_found', status: 404 },
  ]);
  assert.deepEqual(w.checked, [['https://ok.example.com/', 'https://missing.example.com/x']]);
  // The log: counts only, never an address.
  const logged = w.lines.join('\n');
  assert.match(logged, /links checked 2: ok 1, not_found 1/);
  assert.ok(!logged.includes('example.com'));
});

test('site/check-links refuses http, 41 addresses and a missing list before checking anything', async () => {
  const w = world();
  const http = await w.call('POST', 'site/check-links', { body: { urls: ['http://example.com/'] } });
  assert.equal(http.status, 400);
  assert.equal(http.code, 'not_https');
  const many = await w.call('POST', 'site/check-links', { body: { urls: Array.from({ length: 41 }, (_, i) => `https://e${i}.example.com/`) } });
  assert.equal(many.status, 400);
  assert.equal(many.code, 'too_many');
  assert.equal((await w.call('POST', 'site/check-links', { body: {} })).code, 'invalid_request');
  assert.equal(w.checked.length, 0);
  // A body over its limit is refused before it is read.
  const big = await w.call('POST', 'site/check-links', { text: JSON.stringify({ urls: ['https://example.com/' + 'a'.repeat(LINKS_BODY_BYTES)] }) });
  assert.equal(big.status, 413);
});

test('site/check-links: 10 calls per 10 minutes per staff member, then 429 with Retry-After', async () => {
  const w = world();
  const body = { urls: ['https://example.com/'] };
  for (let i = 0; i < RATE_LIMITS.site_links.max; i++) assert.equal((await w.call('POST', 'site/check-links', { body })).status, 200, `call ${i + 1}`);
  const eleventh = await w.call('POST', 'site/check-links', { body });
  assert.equal(eleventh.status, 429);
  assert.equal(eleventh.code, 'rate_limited');
  assert.equal(eleventh.message, LINKS_RATE_MESSAGE);
  assert.equal(eleventh.headers.get('retry-after'), '600');
  assert.equal(w.checked.length, 10);
  // Another person on the team has their own count.
  assert.equal((await w.call('POST', 'site/check-links', { as: 'staff', body })).status, 200);
  assert.deepEqual(RATE_LIMITS.site_links, { max: 10, windowSeconds: 600 });
});

test('site/check-links when the check itself fails: 503, a code in the log, nothing else', async () => {
  const w = world({ check: async () => { throw Object.assign(new Error('x'), { code: 'EBROKEN' }); } });
  const r = await w.call('POST', 'site/check-links', { body: { urls: ['https://example.com/'] } });
  assert.equal(r.status, 503);
  assert.ok(w.lines.some((l) => l.includes('link check failed') && !l.includes('example.com')));
});
