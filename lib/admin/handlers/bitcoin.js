// Bitcoin from the portal (step 51): POST bitcoin/code, the invoice a person scans at the door, for owners and staff; and
// POST bitcoin/check, "Is Bitcoin ready?", for owners. A flag is dealt with through POST payments/resolve (event.js).
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx. The invoice is the pay page's own
// (lib/pay/bitcoin.js invoiceFor), found by the sign-up's id in place of its pay token: whichever of the two asks first
// makes it, and the other shows the same one. Logs carry codes only: never an id, an invoice, an address or a key.

import { json, errorResponse, codeOf } from '../../http.js';
import { bitcoinConfig, WATCH_MINUTES } from '../../bitcoin/index.js';
import { bitcoinLines, bitcoinState, checkBitcoin } from '../../bitcoin/ready.js';
import { bitcoinOf, invoiceFor, applyRead, bitcoinFailure, bitcoinOff, bitcoinDown } from '../../pay/bitcoin.js';
import { pageOrigin } from '../../pay/routes.js';
import { rateLimitedResponse } from '../../ratelimit.js';
import { isUuid, quietly } from './shared.js';

const NO_CODE = {
  not_unpaid: 'This sign-up does not owe anything any more. Reload the list.',
  nothing_owed: 'This sign-up does not owe anything.',
  event_over: 'This event is over, so no code can be shown for it.',
  pending: 'A payment for this sign-up is on its way already.',
};
const GONE = 'This sign-up is no longer there. It may have been removed on another phone. Reload the list.';

// POST bitcoin/code: { registration_id, make, have }. make: a new invoice may be made (Show a code, Get a new code); without
// it, how the one on the screen stands. Answers { invoice: its state (stateOf), or null }.
export async function bitcoinCode(ctx) {
  const id = ctx.body.registration_id;
  if (!isUuid(id)) return errorResponse(400, 'invalid', GONE, 'registration_id');
  const bitcoin = bitcoinOf(ctx.deps);
  if (!bitcoin.client) return bitcoinOff();
  const make = ctx.body.make === true;
  const have = !make && typeof ctx.body.have === 'string' ? ctx.body.have.slice(0, 80) : '';
  try {
    const r = await invoiceFor({ ...ctx, origin: pageOrigin(ctx.request) }, bitcoin, { registrationId: id }, { make, have, source: 'team' });
    if (r.kind === 'down') return bitcoinDown();
    if (r.kind === 'invoice') return json(200, { ok: true, invoice: r.state });
    return make ? errorResponse(409, 'not_payable', NO_CODE[r.reason] || NO_CODE.not_unpaid) : json(200, { ok: true, invoice: null });
  } catch (err) {
    return bitcoinFailure(ctx, err, 'bitcoin/code', () => errorResponse(404, 'not_found', GONE));
  }
}

/** What the overview says of it: whether it is on and where; for owners each part's line too. Never a value. */
export function bitcoinStatus(env, owner) {
  const c = bitcoinConfig(env);
  const lines = bitcoinLines(env);
  return { configured: c.configured, env: c.env, ...(owner ? { state: bitcoinState(lines), lines } : {}) };
}

const CAME = ['seen', 'underpaid', 'paid'], CATCH_UP_MS = 6000;
export const BITCOIN_CHECK_RATE = 'The service has been asked six times in the last hour. Wait a while, then check again.';

// POST bitcoin/check (owners, at most 6 an hour for the team): asks the service whether it answers and takes the key, and
// reads again every invoice that can still change (the last 20), so that a payment whose notification was lost is caught up. { checked_at, state, lines,
// caught }: caught is how many payments that brought. What is not read within 6 seconds is left for the next time.
export async function checkBitcoinNow(ctx) {
  const { env, log, now, store } = ctx.deps;
  // Previews share the database: their checks are counted apart from the live site's.
  const limit = await ctx.deps.limitFor('bitcoin_check', `bitcoin:${env.VERCEL_ENV || 'local'}`);
  if (!limit.ok) return rateLimitedResponse(limit.retryAfter, BITCOIN_CHECK_RATE);
  const { config, client } = bitcoinOf(ctx.deps);
  const lines = await checkBitcoin(env, client);
  let caught = 0;
  if (client && lines.every((l) => l.ok)) {
    await quietly(ctx, 'bitcoin invoices', async () => {
      const until = Date.now() + CATCH_UP_MS;
      for (const i of await store.bitcoinOpen(config.env, new Date(now() - WATCH_MINUTES * 60_000).toISOString())) {
        if (Date.now() > until) break;
        const r = await client.read(i.service_id);
        if (!r.ok || !r.invoice?.status || r.invoice.status === 'waiting') continue;
        if (r.invoice.status === i.status && (r.invoice.missingSats || 0) === (Number(i.missing_sats) || 0)) continue;
        const d = await applyRead(store, config, r.invoice, { source: 'team', invoiceId: i.id }).catch((err) => { log.warn('admin: bitcoin invoice not read again:', codeOf(err)); return null; });
        if (d && d.outcome !== 'no_change' && CAME.includes(r.invoice.status)) caught += 1;
      }
    });
  }
  log.info(`admin: bitcoin check ${lines.map((l) => `${l.part} ${l.code}`).join(', ')}, ${caught} caught up`);
  return json(200, { ok: true, checked_at: new Date(now()).toISOString(), state: bitcoinState(lines), lines, caught });
}
