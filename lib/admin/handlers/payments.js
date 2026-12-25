// The payments record (step 49), for owners: GET payments (the list, its total and its parts; or, with ?unpaid=1, who
// still owes), GET payments/entry (one sign-up's receipt) and GET payments/export (the CSV). And GET payments/guide (step 52).
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx. Everything is read from the
// functions in supabase/migrations/0020_payments_record.sql; until that is applied, each answers 503 payments_not_ready.
// Nothing here writes a payment: that is POST payment (event.js), POST payments/refund (paypal.js) and /api/pay. Logs carry codes only: never an address,
// a name, a password, a token or a cookie.

import { json, errorResponse, respond, codeOf } from '../../http.js';
import { guideOf } from '../guides.js';
import {
  RECORD_NOT_READY, RECORD_PAGE, UNPAID_MAX, readRecordQuery, readEntryId, recordOf, receiptOf, unpaidOf, recordCsv, recordFileName,
} from '../record.js';
import { paypalOf, rowOf } from '../payments.js';
import { bitcoinReceipt } from '../bitcoin.js';
import { refundView } from './paypal.js';
import { dbAnswer, missingFunction, quietly, refused } from './shared.js';

function answerFor(ctx, err, what) {
  if (missingFunction(err)) return errorResponse(503, 'payments_not_ready', RECORD_NOT_READY);
  return dbAnswer(ctx, err, what);
}

// GET payments?method=&event=&when=&before=, or ?unpaid=1 for the sign-ups a payment can be recorded for.
export async function paymentsScreen(ctx) {
  const params = ctx.url.searchParams;
  const { store } = ctx.deps;
  try {
    if (params.get('unpaid') === '1') return json(200, { unpaid: unpaidOf(await store.unpaidSignups(UNPAID_MAX)) });
    const q = readRecordQuery(params);
    if (!q.ok) return refused(q);
    return json(200, recordOf(await store.paymentEntries({ ...q.value, limit: RECORD_PAGE + 1 }), RECORD_PAGE));
  } catch (err) {
    return answerFor(ctx, err, 'payments');
  }
}

// GET payments/entry?id=<entry>: every entry of its sign-up, in order, and the sign-up as it is now. paypal (step 50):
// the sign-up's PayPal payments, when an entry is of one, as the sign-up itself shows them; they stay when it is removed.
export async function paymentReceipt(ctx) {
  const id = readEntryId(ctx.url.searchParams);
  if (!id.ok) return refused(id);
  let d;
  try {
    d = await ctx.deps.store.paymentReceipt(id.value);
  } catch (err) {
    return answerFor(ctx, err, 'receipt');
  }
  if (!d) return errorResponse(404, 'not_found', 'That payment is not in the record. Reload the list.');
  const receipt = receiptOf(d);
  if (receipt.entries.some((e) => e.online)) {
    await quietly(ctx, 'payments', async () => {
      const rows = (await ctx.deps.store.paypalPaymentsOf(receipt.pass_code)).map(rowOf);
      receipt.paypal = paypalOf({ payments: rows }, await refundView(ctx, rows), receipt.registration?.payment_status);
    });
  }
  // Step 51: the sign-up's bitcoin payments: the satoshis, the rate, the network and the number of each.
  if (receipt.entries.some((e) => e.source === 'bitcoin')) {
    await quietly(ctx, 'bitcoin', async () => {
      const rows = await ctx.deps.store.bitcoinInvoicesOf?.({ passCode: receipt.pass_code });
      receipt.bitcoin = (rows || []).filter((r) => r.status === 'paid' || r.status === 'refunded').map(bitcoinReceipt);
    });
  }
  return json(200, receipt);
}

// GET payments/guide?name=paypal or bitcoin (step 52): "The guide" on the two cards, from the repository's own doc.
export async function paymentsGuide(ctx) {
  let guide;
  try {
    guide = guideOf(ctx.url.searchParams.get('name') || '');
  } catch (err) {
    ctx.deps.log.error('admin: guide not read:', codeOf(err));
    return errorResponse(503, 'unavailable', 'The guide could not be read just now. Try again in a minute.');
  }
  return guide ? json(200, guide) : errorResponse(404, 'not_found', 'There is no such guide.');
}

// GET payments/export?method=&event=&when=: every entry the screen's filters leave, as a CSV, and an audit row first, as
// the entrants' export does.
export async function paymentsExport(ctx) {
  const q = readRecordQuery(ctx.url.searchParams);
  if (!q.ok) return refused(q);
  const { store } = ctx.deps;
  let d;
  try {
    d = recordOf(await store.paymentEntries({ ...q.value, before: null, limit: null }), Infinity);
  } catch (err) {
    return answerFor(ctx, err, 'payments export');
  }
  try {
    await store.audit(ctx.staff.id, 'payments_export', null, null, {
      event: q.value.event, method: q.value.method, rows: d.count, total_cents: d.total_cents,
    });
  } catch (err) {
    return dbAnswer(ctx, err, 'payments export');
  }
  return respond(200, recordCsv(d.entries), {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="${recordFileName(q.value, new Date(ctx.deps.now()))}"`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
}
