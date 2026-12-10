// GET /api/health
// 200 { ok: true, events: <row count>, email: { configured, team_inbox }, paypal: { configured, env },
// media: { configured } } when the database answers, otherwise a 500 with a plain message.
// email.configured is true when RESEND_API_KEY and EMAIL_FROM are both set; team_inbox is how many addresses
// TEAM_INBOX holds. paypal: { configured, env }: configured is true when PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET and
// PAYPAL_ENV (sandbox or live) are all set; env is sandbox, live or null. media.configured is true when uploading
// photos and videos is on: BLOB_READ_WRITE_TOKEN is set, or the Blob store's OIDC connection (BLOB_STORE_ID). Values
// never appear, only booleans, counts and the environment's name.

import { db } from '../lib/db.js';
import { emailHealth } from '../lib/email.js';
import { paypalHealth } from '../lib/paypal.js';
import { mediaHealth } from '../lib/blob.js';

const NO_STORE = { 'cache-control': 'no-store' };

export default {
  async fetch(request) {
    if (request.method !== 'GET') {
      return new Response('Method not allowed', { status: 405, headers: { ...NO_STORE, allow: 'GET', 'content-type': 'text/plain; charset=utf-8' } });
    }
    try {
      const { count, error } = await db()
        .from('events')
        .select('*', { count: 'exact', head: true })
        .abortSignal(AbortSignal.timeout(5000));
      if (error) throw error;
      return Response.json({ ok: true, events: count, email: emailHealth(), paypal: paypalHealth(), media: mediaHealth() }, { headers: NO_STORE });
    } catch (err) {
      console.error('health: database check failed:', err?.message || err?.code || err);
      return new Response('The database cannot be reached.', { status: 500, headers: { ...NO_STORE, 'content-type': 'text/plain; charset=utf-8' } });
    }
  },
};
