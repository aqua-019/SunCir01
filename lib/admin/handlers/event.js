// The overview and the events: GET overview; GET timeline (step 48); the event screen (step 5), GET event, POST checkin, POST payment,
// POST payments/resolve, POST registration/update, POST registration/remove, GET export and GET waiver; and (step 8)
// POST event/create, POST event/update and POST event/delete.
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx (step 18 moved them here from
// routes.js). Logs carry codes only: never an address, a name, a password, a token or a cookie.

import { json, errorResponse, respond, codeOf, PUBLIC_DATA_TAGS } from '../../http.js';
import { emailHealth, emailConfig } from '../../email.js';
import { paypalConfig, paypalHealth, siteUrl } from '../../paypal.js';
import { overviewEventOf } from '../team.js';
import {
  readSlug, readCheckin, readPayment, readCorrection, readRemoval, eventDetailOf, registrationOf, totalsOf, exportRows,
  toCsv, exportFileName, waiverOfRow,
} from '../entrants.js';
import { passEmailOf } from '../mail.js';
import { paypalOf, flagOf, readPaymentId } from '../payments.js';
import { entryOf } from '../record.js';
import { refundView } from './paypal.js';
import { bitcoinStatus } from './bitcoin.js';
import { linesOf, bitcoinFlagOf } from '../bitcoin.js';
import { bitcoinHealth } from '../../bitcoin/index.js';
import { readyLines, readyState, webhookAddress } from '../../pay/ready.js';
import { readEventCreate, readEventUpdate, adminEventOf, warningsOf } from '../events.js';
import { mediaHealth } from '../../blob.js';
import { formQuestions } from '../../forms.js';
import { countsOf } from '../../waitlist.js';
import { venueToday } from '../../../public/shared/rules.js';
import { timelineOf } from '../timeline.js';
import { crewNeeded, addDays } from '../today.js';
import {
  NO_EVENT, dbAnswer, quietly, isUuid, passCounts, refused, passWaitingOf, step8Answer, upgradedDoc, clearPublicData, siteLists,
  missingFunction,
} from './shared.js';

// ---------------------------------------------------------------- GET overview

export async function overview(ctx) {
  let data;
  try {
    data = await ctx.deps.store.overview();
  } catch (err) {
    return dbAnswer(ctx, err, 'overview');
  }
  // The waiting passes as the portal sends them: test addresses and undeliverable ones apart. Missing (an older
  // database) is null.
  const owner = ctx.staff.role === 'owner';
  const [waiting, flags] = await Promise.all([
    passCounts(ctx),
    owner ? paymentFlags(ctx) : null,
  ]);
  return json(200, {
    today: data?.today ?? null,
    events: (data?.events || []).map(overviewEventOf),
    new_messages: Number(data?.new_messages) || 0,
    pass_emails_waiting: Number(data?.pass_emails_waiting) || 0,
    pass_emails: passWaitingOf(waiting),
    email: emailHealth(ctx.deps.env),
    paypal: paypalStatus(ctx.deps.env, owner ? ctx.request : null),
    bitcoin: bitcoinStatus(ctx.deps.env, owner),
    media: mediaHealth(ctx.deps.env),
    // Owners only: flagged PayPal payments nobody has dealt with yet. null when they could not be read.
    ...(owner ? { payment_flags: flags } : {}),
  });
}

// Whether paying online is on, in which environment, and whether the webhook is set up; state (step 50): all of it in one
// word, from the settings alone. request, for owners: each part's line and the webhook's address too, for the card on
// Payments (lib/pay/ready.js). Never a value.
export function paypalStatus(env, request = null) {
  const c = paypalConfig(env);
  const lines = readyLines(env);
  return {
    ...paypalHealth(env), webhook: c.configured && Boolean(c.webhookId), links_in_email: c.configured && Boolean(siteUrl(env)),
    state: readyState(lines), ...(request ? { lines, address: webhookAddress(request, env) } : {}),
  };
}

// Both services' (step 51: Bitcoin's have service: 'bitcoin' and their words), the latest first. null when either cannot be read.
async function paymentFlags(ctx) {
  let both = null;
  await quietly(ctx, 'payment flags', async () => { both = await Promise.all([ctx.deps.store.paymentFlags?.(), ctx.deps.store.bitcoinFlags?.() ?? []]); });
  if (!both?.every(Array.isArray)) return null;
  const view = await refundView(ctx, both[0]);
  return both[0].map((f) => flagOf(f, view)).concat(both[1].map(bitcoinFlagOf)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// ---------------------------------------------------------------- GET timeline

// What Events shows beside the overview's rows (step 48): { next, past } (lib/admin/timeline.js). Apart from the overview,
// which six other screens read. The numbers, the flyers and the crew spots are each left out on their own when unread.
export async function timeline(ctx) {
  const { store, now, log } = ctx.deps;
  const today = venueToday(new Date(now()));
  const extra = async (what, fn) => {
    try {
      return (await fn()) ?? null;
    } catch (err) {
      log.error(`admin: timeline: ${what} not read:`, codeOf(err));
      return null;
    }
  };
  let rows;
  let rest;
  try {
    [rows, ...rest] = await Promise.all([
      store.timeline(),
      extra('numbers', async () => (await store.numbersEvents())?.events),
      extra('flyers', () => store.eventsWithoutFlyer(today, addDays(today, 3660))),
      siteLists(ctx),
    ]);
  } catch (err) {
    return dbAnswer(ctx, err, 'timeline');
  }
  const [numbers, flyers, lists] = rest;
  return json(200, timelineOf({ role: ctx.staff.role, today, rows, numbers, flyers, needed: crewNeeded(lists?.roles) }));
}

// ---------------------------------------------------------------- the event screen (step 5)

// What every change answers: the sign-up as it is now and the event's totals, so the screen can redraw that one
// row and the numbers at the top without reloading the list.
function changed(d, count) {
  return json(200, { ok: true, changed: count, registration: registrationOf(d.registration), totals: totalsOf(d.totals) });
}

// The payments record's entries by sign-up (step 49), for an event or one sign-up. null before 0020 is applied, which is
// no error, and when they cannot be read: the sign-up then shows without them.
async function readEntries(ctx, slug, registrationId) {
  let rows = null;
  await quietly(ctx, 'payments record', async () => {
    try {
      rows = await ctx.deps.store.registrationEntries?.(slug, registrationId);
    } catch (err) {
      if (!missingFunction(err)) throw err;
    }
  });
  return Array.isArray(rows) ? rows : null;
}
const entriesOf = (rows, id) => (rows.find((x) => String(x.registration_id) === String(id))?.entries || []).map(entryOf);

// GET event?slug=dec19: the event, its totals, and every sign-up with its people. Any status, drafts included.
export async function eventDetail(ctx) {
  const slug = readSlug(ctx.url.searchParams.get('slug'));
  if (!slug.ok) return refused(slug);
  let data;
  let passes = null;
  let payments = null;
  let waitlist = null;
  let entries = null;
  let lines = null;
  try {
    [data] = await Promise.all([
      ctx.deps.store.eventDetail(slug.value),
      quietly(ctx, 'bitcoin', async () => { lines = linesOf(await ctx.deps.store.bitcoinInvoicesOf?.({ slug: slug.value }) ?? []); }),
      quietly(ctx, 'pass emails', async () => { passes = await ctx.deps.store.eventPassEmails?.(slug.value); }),
      quietly(ctx, 'payments', async () => { payments = await ctx.deps.store.registrationPayments?.(slug.value, null); }),
      // step 25: the waitlist in numbers. null before 0015, or if it cannot be read: then no Waitlist part shows.
      quietly(ctx, 'waitlist', async () => { waitlist = await ctx.deps.store.waitlistSummary?.(slug.value); }),
      readEntries(ctx, slug.value, null).then((rows) => { entries = rows; }),
    ]);
  } catch (err) {
    return dbAnswer(ctx, err, 'event');
  }
  if (!data) return errorResponse(404, 'not_found', NO_EVENT);
  const detail = eventDetailOf(data);
  // How each sign-up's latest pass email went (step 6). If that cannot be read, the list still shows.
  if (Array.isArray(passes)) {
    const byId = new Map(passes.map((p) => [String(p.registration_id), p]));
    for (const r of detail.registrations) r.pass_email = passEmailOf(byId.get(String(r.id)));
  }
  // Its PayPal payments (step 7): paid online, and any flag. null for a sign-up with none. Not set if unreadable.
  if (Array.isArray(payments)) {
    const byId = new Map(payments.map((p) => [String(p.registration_id), p]));
    const view = await refundView(ctx, payments.flatMap((p) => p.payments || []));
    for (const r of detail.registrations) r.paypal = paypalOf(byId.get(String(r.id)), view, r.payment_status);
  }
  // How it was paid (step 49): its entries in the payments record. Not set before 0020, or if unreadable.
  if (entries) for (const r of detail.registrations) r.entries = entriesOf(entries, r.id);
  detail.email = { configured: emailConfig(ctx.deps.env).configured };
  detail.paypal = paypalHealth(ctx.deps.env);
  // Step 51: whether a code can be shown for a sign-up that owes, and what each one's own invoice says.
  detail.bitcoin = bitcoinHealth(ctx.deps.env).configured;
  if (lines) for (const r of detail.registrations) r.bitcoin = lines[r.id] ?? null;
  detail.waitlist = waitlist ? countsOf(waitlist) : null;
  return json(200, detail);
}

// POST checkin: { registration_id, entrant_ids, checked_in }. Leave entrant_ids out for everyone on the sign-up.
export async function checkin(ctx) {
  const r = readCheckin(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.checkin(ctx.staff.id, r.value);
    return changed(d, Number(d?.changed) || 0);
  } catch (err) {
    return dbAnswer(ctx, err, 'check-in');
  }
}

// POST payment: { registration_id, status, method, note }. A sign-up PayPal marked paid is for owners only
// (payment_online); the answer carries its PayPal payments again, since the change may have moved them.
export async function payment(ctx) {
  const r = readPayment(ctx.body, ctx.staff.role);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.setPayment(ctx.staff.id, r.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'payment');
  }
  const answer = { ok: true, changed: d?.changed === true, registration: registrationOf(d.registration), totals: totalsOf(d.totals) };
  await quietly(ctx, 'payments', async () => {
    const rows = await ctx.deps.store.registrationPayments?.(null, r.value.registrationId);
    if (Array.isArray(rows)) answer.registration.paypal = paypalOf(rows[0], await refundView(ctx, rows[0]?.payments), answer.registration.payment_status);
  });
  const entries = await readEntries(ctx, null, r.value.registrationId);
  if (entries) answer.registration.entries = entriesOf(entries, r.value.registrationId);
  return json(200, answer);
}

// POST payments/resolve (owners): { id, service }. A flagged payment has been dealt with (refunded or checked in PayPal; with
// service 'bitcoin', settled or sent back from the wallet). Answers the flags still open.
export async function resolvePayment(ctx) {
  const r = readPaymentId(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store[ctx.body.service === 'bitcoin' ? 'resolveBitcoin' : 'resolvePayment'](ctx.staff.id, r.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'payment flag');
  }
  return json(200, { ok: true, changed: d?.changed === true, payment_flags: await paymentFlags(ctx) });
}

// POST registration/update (owners): { registration_id, contact_email, contact_phone, people: [{ id, name }] }.
export async function updateRegistration(ctx) {
  const r = readCorrection(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.updateRegistration(ctx.staff.id, r.value);
    return changed(d, d?.changed === true);
  } catch (err) {
    return dbAnswer(ctx, err, 'correction');
  }
}

// POST registration/remove (owners): { registration_id, reason, payment_status }.
export async function removeRegistration(ctx) {
  const r = readRemoval(ctx.body);
  if (!r.ok) return refused(r);
  try {
    const d = await ctx.deps.store.removeRegistration(ctx.staff.id, r.value);
    return json(200, { ok: true, removed: { id: d?.removed?.id ?? r.value.registrationId, pass_code: d?.removed?.pass_code ?? null }, totals: totalsOf(d?.totals) });
  } catch (err) {
    return dbAnswer(ctx, err, 'removal');
  }
}

// GET export?event=dec19 (owners): one row per person as a CSV download. The export is recorded before the file is
// answered: if the audit row cannot be written, nothing leaves.
export async function exportCsv(ctx) {
  const slug = readSlug(ctx.url.searchParams.get('event'), 'event');
  if (!slug.ok) return refused(slug);
  const { store } = ctx.deps;
  let data;
  try {
    data = await store.eventDetail(slug.value);
  } catch (err) {
    return dbAnswer(ctx, err, 'export');
  }
  if (!data) return errorResponse(404, 'not_found', NO_EVENT);

  const detail = eventDetailOf(data);
  // The question columns follow the published sign-up form's order (step 15). If it cannot be read, they follow the
  // order the answers first appear in.
  let order = [];
  await quietly(ctx, 'site', async () => {
    const site = await store.site();
    const doc = site?.published?.doc ? upgradedDoc(site.published.doc) : null;
    order = formQuestions(doc, 'signup').map((q) => q.id);
  });
  const rows = exportRows(detail, order);
  try {
    await store.audit(ctx.staff.id, 'export', 'event', data.event?.id ?? null, {
      event: slug.value, registrations: detail.registrations.length, people: rows.length - 1,
    });
  } catch (err) {
    return dbAnswer(ctx, err, 'export');
  }
  return respond(200, toCsv(rows), {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="${exportFileName(slug.value, new Date(ctx.deps.now()))}"`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
}

// GET waiver?id=<uuid> (owners, staff): one waiver wording a sign-up accepted (step 15), word for word.
export async function waiver(ctx) {
  const id = ctx.url.searchParams.get('id');
  if (!isUuid(id)) return errorResponse(400, 'invalid', 'This waiver could not be found. Reload the sign-up.', 'id');
  let w;
  try {
    w = await ctx.deps.store.waiver(id);
  } catch (err) {
    return dbAnswer(ctx, err, 'waiver');
  }
  if (!w) return errorResponse(404, 'not_found', 'This waiver could not be found. Reload the sign-up.');
  return json(200, { waiver: waiverOfRow(w) });
}

// ---------------------------------------------------------------- events, results, records and claims (step 8)

export const CHANGED_ELSEWHERE =
  'Someone else saved this event since you opened it. Nothing you changed was saved. Here it is as it is now: make your change again.';

// POST event/create (owners): { slug, name, event_date, kind, ...any other field but status }. Always a draft.
export async function createEvent(ctx) {
  const r = readEventCreate(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.createEvent(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'new event');
  }
  return json(200, { ok: true, event: adminEventOf(d?.event) });
}

// The event's fields /api/results and /api/media show (public_results in 0008, public_media in 0009): a change to one
// clears both from the CDN (step 19), as a change to a result or a photo does.
const PUBLIC_EVENT_FIELDS = new Set(['slug', 'name', 'event_date', 'status', 'challenges']);

// POST event/update (owners): { slug, updated_at, ...the fields that changed }. If someone saved the event since
// updated_at, nothing is saved: 409 changed_elsewhere with the event as it is now, so the screen can show it.
export async function updateEvent(ctx) {
  const r = readEventUpdate(ctx.body);
  if (!r.ok) return refused(r);
  let d;
  try {
    d = await ctx.deps.store.updateEvent(ctx.staff.id, r.value);
  } catch (err) {
    return step8Answer(ctx, err, 'event change');
  }
  const event = adminEventOf(d?.event);
  if (d?.changed_elsewhere === true) {
    return json(409, { error: { code: 'changed_elsewhere', message: CHANGED_ELSEWHERE, field: null }, event });
  }
  const fields = Array.isArray(d?.fields) ? d.fields.filter((f) => typeof f === 'string') : [];
  if (d?.changed === true && fields.some((f) => PUBLIC_EVENT_FIELDS.has(f))) {
    await clearPublicData(ctx, PUBLIC_DATA_TAGS.results);
    await clearPublicData(ctx, PUBLIC_DATA_TAGS.media);
  }
  return json(200, {
    ok: true,
    changed: d?.changed === true,
    fields,
    event,
    warnings: warningsOf(d?.warnings),
  });
}

// POST event/delete (owners): { slug }. Only a draft that nothing refers to (409 in_use otherwise).
export async function deleteEvent(ctx) {
  const slug = readSlug(ctx.body.slug);
  if (!slug.ok) return refused(slug);
  let d;
  try {
    d = await ctx.deps.store.deleteEvent(ctx.staff.id, slug.value);
  } catch (err) {
    return step8Answer(ctx, err, 'event delete');
  }
  return json(200, { ok: true, deleted: { slug: d?.deleted?.slug ?? slug.value } });
}
