// GET /api/health
// 200 { ok: true, events: <row count>, email: { configured, team_inbox } } when the database answers,
// otherwise a 500 with a plain message.
// email.configured is true when RESEND_API_KEY and EMAIL_FROM are both set; team_inbox is how many addresses
// TEAM_INBOX holds. Values never appear, only the boolean and the count.

import { db } from '../lib/db.js';
import { emailHealth } from '../lib/email.js';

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
      return Response.json({ ok: true, events: count, email: emailHealth() }, { headers: NO_STORE });
    } catch (err) {
      console.error('health: database check failed:', err?.message || err?.code || err);
      return new Response('The database cannot be reached.', { status: 500, headers: { ...NO_STORE, 'content-type': 'text/plain; charset=utf-8' } });
    }
  },
};
