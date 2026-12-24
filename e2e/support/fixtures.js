// What every browser test shares: the test data's accounts, a reset before each test, the three settings, the fakes'
// records, and the browser-side fakes for Vercel Blob and PayPal's approval page. Tests find things by role and
// visible text; the only ids used are the hidden honeypot fields, which have no role or visible text by design.
import { test as base, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { readEnvFile } from '../../scripts/env-file.mjs';
import { runSql, rows, value, literal, entriesGoneSql } from '../../scripts/sql.mjs';

export { expect };
export const BASE = `https://localhost:${Number(process.env.SC_PORT || 3443)}`;
const ENV_FILE = join(import.meta.dirname, '../../.env.test');

/** A value from .env.test, read afresh: the seed writes new passwords on every run. Never print one. */
export function testEnv(name) {
  return process.env[name] ?? readEnvFile(ENV_FILE)[name];
}
export const account = (role) => ({ email: testEnv(`SC_${role.toUpperCase()}_EMAIL`), password: testEnv(`SC_${role.toUpperCase()}_PASSWORD`) });

/**
 * A password a journey makes or reads while it runs. Traces keep what was typed and sent, so it is listed in
 * .e2e-secrets (git-ignored), and scripts/scrub-artifacts.mjs takes it out of the reports before CI uploads them.
 * Answers the value.
 */
export function secret(value) {
  appendFileSync(join(import.meta.dirname, '../../.e2e-secrets'), `${value}\n`, { mode: 0o600 });
  return value;
}

export const sql = { run: runSql, rows, value, literal };

/** A short unique suffix, so a journey can run again (and in both browsers) on the same data. */
export const unique = () => randomUUID().slice(0, 8);

// The requests each page has sent and not had an answer to yet (step 19): settle() in views.js waits until none is
// left, instead of waiting for the network to go quiet. Media streams are left out: a video may keep one open.
const OPEN = new WeakMap();
const WAITED_FOR = new Set(['document', 'stylesheet', 'script', 'image', 'font', 'fetch', 'xhr']);
function track(page) {
  const open = new Set();
  OPEN.set(page, open);
  page.on('request', (r) => { if (WAITED_FOR.has(r.resourceType())) open.add(r); });
  page.on('requestfinished', (r) => open.delete(r));
  page.on('requestfailed', (r) => open.delete(r));
}
/** Resolves once every request the page (or a frame in it) has sent has its answer. */
export async function answered(page, timeout = 15_000) {
  const open = OPEN.get(page);
  if (!open) return;
  const until = Date.now() + timeout;
  while (open.size) {
    if (Date.now() > until) throw new Error(`still waiting for: ${[...open].map((r) => `${r.method()} ${new URL(r.url()).pathname}`).join(', ')}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

export const test = base.extend({
  // Before every test: no rate-limit counts and nothing in the fakes. After it: email, PayPal and Blob on again, the
  // database reachable, and not a preview deployment.
  trackRequests: [async ({ page }, use) => {
    track(page);
    await use();
  }, { auto: true }],

  // June Circuit (jun15) has 60 places, which the pictures show, and every journey shares it: whatever sign-ups a journey
  // makes there, by the API, the page, the door or a walk-up, go again when it ends. A journey that makes many has an
  // event of its own (makeEvent). The views of the screenshots, axe and the ASSERT checks clear up after themselves.
  resetEach: [async ({ request }, use, info) => {
    const journey = ['chromium', 'webkit'].includes(info.project.name);
    const june = "select g.id from public.registrations g join public.events e on e.id = g.event_id where e.slug = 'jun15'";
    const before = rows(`truncate table public.rate_limit_hits; ${june};`).map(([id]) => literal(id));
    // The payments record (0020) keeps an entry when its sign-up goes: a journey's own entries go with it here.
    const kept = journey ? rows('select id from public.payment_entries').map(([id]) => literal(id)) : [];
    await request.post('/__fakes/reset');
    await request.post('/__test/settings', { data: { bitcoin: false } }); // on when the server starts, for dev:local
    await use();
    await request.post('/__test/settings', { data: { email: true, paypal: true, bitcoin: false, blob: true, database: true, preview: false, media_storage_mb: null, clock: null } });
    if (journey) {
      const made = `${june} and g.id <> all (array[${before.join(', ')}]::uuid[])`;
      runSql(`begin; ${entriesGoneSql(`e.id <> all (array[${kept.join(', ')}]::uuid[])`)} commit;
        delete from public.payments where registration_id in (${made}); delete from public.bitcoin_invoices where registration_id in (${made}); delete from public.registrations where id in (${made});`);
    }
  }, { auto: true }],

  /**
   * settings({ email: false }): turns a fake service off (or on) through the variables the code already reads.
   * settings({ database: false }): every request from the server to Supabase fails, as with the database stopped.
   * settings({ bitcoin: true }): Bitcoin on, in the dev environment, with the stand-in service (step 51). Off without it.
   * settings({ preview: true }): VERCEL_ENV=preview, as on a preview deployment.
   * settings({ media_storage_mb: 2 }): the photo store's size in MB (step 34); null puts back the one it started with.
   * settings({ clock: '15:30' }): the time in New York that GET today answers for, today (step 48); null for the real one.
   */
  settings: async ({ request }, use) => {
    await use(async (s) => {
      const r = await request.post('/__test/settings', { data: s });
      expect(r.ok()).toBeTruthy();
      return r.json();
    });
  },

  /** What the fakes saw: emails (subject, to, text), PayPal orders and charges, Blob files. */
  fakes: async ({ request }, use) => {
    const state = async () => (await request.get('/__fakes/state')).json();
    await use({
      state,
      emails: async () => (await state()).emails,
      blobFile: async (pathname) => {
        const r = await request.get(`/__fakes/blob/file/${encodeURIComponent(pathname)}`);
        return r.ok() ? r.body() : null;
      },
    });
  },
});

/** Signs in through the portal's own route, so the page's cookies are set. */
export async function signIn(page, role) {
  const r = await page.request.post('/api/admin/login', { data: account(role), headers: { origin: BASE } });
  expect(r.status(), `sign-in as ${role}`).toBe(200);
}

/** One portal call as whoever is signed in on the page, for setting a test up. */
export async function adminCall(page, route, body) {
  const r = body === undefined
    ? await page.request.get(`/api/admin/${route}`)
    : await page.request.post(`/api/admin/${route}`, { data: body, headers: { origin: BASE } });
  return { status: r.status(), data: await r.json().catch(() => null) };
}

/** A sign-up made through POST /api/register, as the page makes one. */
export async function registerByApi(request, { event, people, email, photo = true, site_version, answers }) {
  const youth = people.some((p) => p.division === 'youth');
  const r = await request.post('/api/register', {
    headers: { origin: BASE },
    data: {
      request_id: randomUUID(), event, people, email, phone: '', news_opt_in: false,
      waiver_agreed: true, waiver_name: people[0].name, guardian_confirmed: youth,
      photo_permission: photo, privacy_note: '', website: '',
      // Step 15: the version the form was drawn from and the sign-up's answers (each person's go in people[i].answers).
      ...(site_version === undefined ? {} : { site_version }), ...(answers === undefined ? {} : { answers }),
    },
  });
  const data = await r.json();
  expect(r.status(), JSON.stringify(data?.error || {})).toBe(201);
  return data.registration;
}

/**
 * An open event of a journey's own: free with one place, unless `fields` say otherwise, in December 2030 (after every
 * seeded event, so never the featured one). dropEvent takes it away again, with its sign-ups.
 */
export function makeEvent(u, fields = {}) {
  const e = {
    slug: `wl-${u}`, name: `Tideline Circuit ${u}`, event_date: '2030-12-07', checkin_time: '15:00', start_time: '15:30',
    venue: 'Oceanfront Park', address: '429 1st St S', city: 'Jacksonville Beach, FL', kind: 'free', fee_adult_cents: 0,
    fee_youth_cents: 0, capacity: 1, status: 'open', challenges: '{run,pushups}', ...fields,
  };
  const cols = Object.keys(e);
  runSql(`insert into public.events (${cols.join(', ')}) values (${cols.map((c) => literal(e[c])).join(', ')});`);
  return e;
}
export function dropEvent(slug) {
  runSql(`begin; ${entriesGoneSql(`e.event_id = (select v.id from public.events as v where v.slug = ${literal(slug)})`)} commit;
    delete from public.registrations where event_id = (select id from public.events where slug = ${literal(slug)});
    delete from public.events where slug = ${literal(slug)};`);
}

// ------------------------------------------------------------------ browser-side fakes

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'PUT, GET, HEAD, OPTIONS', 'access-control-allow-headers': '*' };

/** The presigned PUT to vercel.com and the files on Blob's public host, answered by the Blob fake in the dev server. */
export async function routeBlob(page) {
  await page.route(/^https:\/\/vercel\.com\/api\/blob\//, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    // On to the Blob fake with the browser's own body: WebKit does not hand a test the body of a request sent from a
    // Blob, so it cannot be read here and sent on. The fake answers with the CORS headers vercel.com would.
    return route.continue({ url: `${BASE}/__fakes/blob/put${new URL(req.url()).search}` });
  });
  await page.route(/^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\//, async (route) => {
    const pathname = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
    const r = await page.request.get(`/__fakes/blob/file/${encodeURIComponent(pathname)}`);
    return route.fulfill({ status: r.status(), headers: { ...CORS, 'content-type': r.headers()['content-type'] || 'application/octet-stream' }, body: await r.body() });
  });
}

/**
 * PayPal's approval page: approves (or declines, cancels, or leaves the capture pending) the order in the PayPal
 * fake and sends the browser back to /pay as PayPal does. Change `.outcome` on the answer between presses.
 */
export async function routePayPal(page, outcome = 'approve') {
  const ref = { outcome };
  await page.context().route(/^https:\/\/www\.sandbox\.paypal\.com\//, async (route) => {
    const token = new URL(route.request().url()).searchParams.get('token');
    const r = await page.request.post('/__fakes/paypal/approve', { data: { token, outcome: ref.outcome } });
    const { location } = await r.json();
    // A page that sends the browser on, as PayPal's does: WebKit refuses a redirect status from route.fulfill.
    return route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><title>PayPal</title><script>location.replace(${JSON.stringify(location)})</script>` });
  });
  return ref;
}

/** Waits for the home page's live data: events, results and media have answered (no grey placeholders left). */
export async function homeReady(page) {
  await page.waitForFunction(() => !document.querySelector('.ld'));
}
