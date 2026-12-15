// Numbers and Activity (step 27): GET numbers (owners, staff; owners also get how people paid and the returning
// athletes), GET numbers/export (owners) and GET activity (owners).
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx. Every number is read from
// the functions in supabase/migrations/0017_numbers.sql; until that is applied, each answers 503 not_ready. Logs carry
// codes only: never an address, a name (a returning athlete's least of all), a password, a token or a cookie.

import { json, errorResponse, respond } from '../../http.js';
import {
  NOT_READY, ACTIVITY_PAGE, readNumbersQuery, readActivityQuery, isNotReady, numbersOf, activityOf, numbersCsv,
  numbersFileName,
} from '../numbers.js';
import { NO_EVENT, dbAnswer, refused } from './shared.js';

function answerFor(ctx, err, what) {
  if (isNotReady(err)) return errorResponse(503, 'not_ready', NOT_READY);
  return dbAnswer(ctx, err, what);
}

// Each kind of number from its own function, all at once: one request from the portal, one wait.
async function readNumbers(ctx, q, owner) {
  const { store } = ctx.deps;
  const [events, signups, payments, returning] = await Promise.all([
    store.numbersEvents(),
    store.numbersSignups(q.event, q.compare),
    owner ? store.numbersPayments() : null,
    owner ? store.numbersReturning() : null,
  ]);
  return { events, signups, payments, returning };
}

// ---------------------------------------------------------------- GET numbers

export async function numbersScreen(ctx) {
  const q = readNumbersQuery(ctx.url.searchParams);
  if (!q.ok) return refused(q);
  const owner = ctx.staff.role === 'owner';
  let data;
  try {
    data = await readNumbers(ctx, q, owner);
  } catch (err) {
    return answerFor(ctx, err, 'numbers');
  }
  if (q.event && !data.signups?.chosen) return errorResponse(404, 'not_found', NO_EVENT);
  return json(200, numbersOf(data, owner));
}

// ---------------------------------------------------------------- GET numbers/export (owners)

// The numbers the screen shows, as a CSV, and an audit row first, as the entrants' export does. Never a returning
// athlete's name: the file holds only how many came back.
export async function numbersExport(ctx) {
  const q = readNumbersQuery(ctx.url.searchParams);
  if (!q.ok) return refused(q);
  const { store } = ctx.deps;
  let answer;
  try {
    answer = numbersOf(await readNumbers(ctx, q, true), true);
  } catch (err) {
    return answerFor(ctx, err, 'numbers export');
  }
  if (q.event && !answer.signups.chosen) return errorResponse(404, 'not_found', NO_EVENT);
  try {
    await store.audit(ctx.staff.id, 'numbers_export', null, null, {
      event: answer.signups.chosen?.slug ?? null, compare: answer.signups.compare.length, events: answer.events.length,
    });
  } catch (err) {
    return dbAnswer(ctx, err, 'numbers export');
  }
  const at = new Date(ctx.deps.now());
  return respond(200, numbersCsv(answer, at), {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="${numbersFileName(at)}"`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
}

// ---------------------------------------------------------------- GET activity (owners)

export async function activityScreen(ctx) {
  const q = readActivityQuery(ctx.url.searchParams);
  if (!q.ok) return refused(q);
  let data;
  try {
    data = await ctx.deps.store.activity({
      beforeAt: q.beforeAt, beforeId: q.beforeId, staff: q.staff, event: q.event, actions: q.actions,
      limit: ACTIVITY_PAGE + 1,
    });
  } catch (err) {
    return answerFor(ctx, err, 'activity');
  }
  return json(200, activityOf(data, ACTIVITY_PAGE));
}
