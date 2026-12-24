// GET /api/health
// 200 { ok: true, events: <row count>, email: { configured, team_inbox }, paypal: { configured, env },
// bitcoin: { configured, env }, media: { configured } } when the database answers, otherwise a 500 { error: { code: 'database_unreachable', ... } }.
// email.configured is true when RESEND_API_KEY and EMAIL_FROM are both set; team_inbox is how many addresses
// TEAM_INBOX holds. paypal: { configured, env }: configured is true when PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET and
// PAYPAL_ENV (sandbox or live) are all set; env is sandbox, live or null. bitcoin (step 51): the same for the Bitcoin service, whose env is dev, live
// or null. media.configured is true when uploading
// photos and videos is on: BLOB_READ_WRITE_TOKEN is set, or the Blob store's OIDC connection (BLOB_STORE_ID). Values
// never appear, only booleans, counts and the environment's name.

import { db } from '../lib/db.js';
import { emailHealth } from '../lib/email.js';
import { paypalHealth } from '../lib/paypal.js';
import { bitcoinHealth } from '../lib/bitcoin/index.js';
import { mediaHealth } from '../lib/blob.js';
import { json, errorResponse, codeOf } from '../lib/http.js';

export default {
  async fetch(request) {
    if (request.method !== 'GET') {
      return errorResponse(405, 'method_not_allowed', 'Use GET.', null, { allow: 'GET' });
    }
    try {
      const { count, error } = await db()
        .from('events')
        .select('*', { count: 'exact', head: true })
        .abortSignal(AbortSignal.timeout(5000));
      if (error) throw error;
      return json(200, { ok: true, events: count, email: emailHealth(), paypal: paypalHealth(), bitcoin: bitcoinHealth(), media: mediaHealth() });
    } catch (err) {
      console.error('health: database check failed:', codeOf(err));
      return errorResponse(500, 'database_unreachable', 'The database cannot be reached.');
    }
  },
};
