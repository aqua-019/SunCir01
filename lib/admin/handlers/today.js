// Today and search (step 23): GET today and GET search.
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx. Logs carry codes and counts
// only: never an address, a name, a password, a token, a cookie, or what someone searched for.

import { json, errorResponse, codeOf } from '../../http.js';
import { cleanLine, length } from '../../fields.js';
import { emailHealth } from '../../email.js';
import { venueToday, featured } from '../../../public/shared/rules.js';
import { overviewEventOf } from '../team.js';
import { siteStateOf } from '../../site/versions.js';
import { todayOf, bandOf, crewNeeded, addDays, venueMinutes, FLYER_DAYS, NIGHT_DAYS } from '../today.js';
import { dbAnswer, passCounts, passWaitingOf, missingFunction, siteLists } from './shared.js';

// ---------------------------------------------------------------- GET today

// Reads one source for Today. A source that fails answers null and logs a code; a function a database without 0013
// does not have yet answers null quietly (it is expected until Aqua applies it).
async function source(ctx, what, fn) {
  try {
    const v = await fn();
    return v === undefined ? null : v;
  } catch (err) {
    if (!missingFunction(err)) ctx.deps.log.error(`admin: today: ${what} not read:`, codeOf(err));
    return null;
  }
}

// Step 25: the waitlists with a spot free. Before 0015 the function is not there: undefined, no row and nothing
// unchecked. Any other failure is null, named in unchecked.
async function waitlists(ctx) {
  try {
    const v = await ctx.deps.store.waitlistToday();
    return Array.isArray(v) ? v : [];
  } catch (err) {
    if (missingFunction(err)) return undefined;
    ctx.deps.log.error('admin: today: waitlists not read:', codeOf(err));
    return null;
  }
}

// Step 40: the open events of the next 30 days with no flyer on the site. Before 0018 the function is not there:
// undefined, no row and nothing unchecked. Any other failure is null, named in unchecked.
async function withoutFlyer(ctx, day) {
  try {
    const v = await ctx.deps.store.eventsWithoutFlyer(day, addDays(day, FLYER_DAYS));
    return Array.isArray(v) ? v : [];
  } catch (err) {
    if (missingFunction(err)) return undefined;
    ctx.deps.log.error('admin: today: flyers not read:', codeOf(err));
    return null;
  }
}

// Step 26: what is handed to the one asking, the booking requests waiting and the volunteers to confirm. Before 0016
// the function is not there: undefined, no row and nothing unchecked. Any other failure is null, named in unchecked.
async function inbox(ctx) {
  try {
    const v = await ctx.deps.store.messagesToday(ctx.staff.id);
    return v && typeof v === 'object' ? v : {};
  } catch (err) {
    if (missingFunction(err)) return undefined;
    ctx.deps.log.error('admin: today: inbox not read:', codeOf(err));
    return null;
  }
}

// Step 37: where the next event is ({ venue, city }), and how many of its crew spots have a confirmed volunteer. The
// places are read for every event ahead, beside the overview, so that naming the next one costs no read after it.
// Unread, or not among them: null, and the next event's line goes without its place and shows the volunteers who
// offered, as before.
function nextExtras(overview, ahead, day, roles) {
  const e = featured(overview?.events || [], day);
  const place = (e && Array.isArray(ahead) && ahead.find((x) => x.slug === e.slug)) || null;
  return { place, crew: place && Number.isInteger(place.confirmed) ? { confirmed: place.confirmed, needed: crewNeeded(roles) } : null };
}

// GET today (owners, staff): everything Today shows in one answer. { today, now, rows, next, band, unchecked,
// new_messages, email_on (owners) }. Each source is read on its own: one that fails leaves its rows out and is named in
// unchecked. now (step 48): the minutes after midnight on New York's clocks, which move the band's sun; band: today's own
// event and the next job (bandOf in lib/admin/today.js).
export async function today(ctx) {
  const { store, env } = ctx.deps;
  const owner = ctx.staff.role === 'owner';
  const emailOn = owner ? emailHealth(env).configured : undefined;
  const at = new Date(ctx.deps.now());
  const now = venueToday(at);
  const [overview, ahead, lists, kinds, site, passes, flags, emails, uploads, waiting, mine, flyers, nights] = await Promise.all([
    source(ctx, 'overview', () => store.overview()),
    store.upcoming ? source(ctx, 'events ahead', () => store.upcoming(now)) : null,
    siteLists(ctx),
    store.listMessagesFiltered
      ? source(ctx, 'message counts', async () => (await store.listMessagesFiltered({ kind: null, status: null, beforeAt: null, beforeId: null, limit: 1 }))?.counts)
      : null,
    source(ctx, 'site state', () => store.siteState()),
    owner && emailOn ? passCounts(ctx) : undefined,
    owner ? source(ctx, 'payment flags', async () => [...((await store.paymentFlags()) || []), ...((await store.bitcoinFlags?.()) || [])]) : undefined,
    owner
      ? source(ctx, 'unfinished emails', async () => {
        const d = await store.listEmails({ kind: null, slug: null, beforeAt: null, beforeId: null, limit: 1 });
        return Array.isArray(d?.unfinished) ? d.unfinished : [];
      })
      : undefined,
    owner ? source(ctx, 'unfinished uploads', async () => (await store.mediaUnfinished()) || []) : undefined,
    store.waitlistToday ? waitlists(ctx) : undefined,
    store.messagesToday ? inbox(ctx) : undefined,
    store.eventsWithoutFlyer ? withoutFlyer(ctx, now) : undefined,
    store.nights ? source(ctx, 'event days', () => store.nights(addDays(now, -NIGHT_DAYS), now)) : undefined,
  ]);
  const day = overview?.today || now;
  const next = nextExtras(overview, ahead, day, lists.roles);
  const out = todayOf({
    role: ctx.staff.role,
    today: day,
    sources: {
      events: overview ? (overview.events || []).map(overviewEventOf) : null,
      newMessages: overview ? Number(overview.new_messages) || 0 : null,
      kinds: kinds && typeof kinds === 'object' ? kinds : null,
      passes: passes === undefined ? undefined : passWaitingOf(passes),
      emailOn,
      paymentFlags: Array.isArray(flags) ? flags : flags === undefined ? undefined : null,
      emails: Array.isArray(emails) ? emails.map((e) => ({ id: e?.id ?? null })) : emails === undefined ? undefined : null,
      uploads: Array.isArray(uploads) ? uploads : uploads === undefined ? undefined : null,
      site: site ? siteStateOf(site, ctx.staff.id) : null,
      waitlists: waiting,
      inbox: mine,
      flyers,
      place: next.place,
      crew: next.crew,
      nights,
    },
  });
  if (out.unchecked.length) ctx.deps.log.warn(`admin: today unchecked ${out.unchecked.length}`);
  return json(200, {
    today: day,
    now: venueMinutes(at),
    rows: out.rows,
    next: out.next,
    band: bandOf({ role: ctx.staff.role, emailOn, today: day, minutes: venueMinutes(at), nights }),
    unchecked: out.unchecked,
    new_messages: overview ? Number(overview.new_messages) || 0 : null,
    ...(owner ? { email_on: emailOn } : {}),
  });
}

// ---------------------------------------------------------------- GET search

// The words go in this request header, never in the address: an address is kept in logs, and a search holds names,
// emails and phone numbers. The browser sends them URI-encoded (a header carries ASCII only).
export const SEARCH_HEADER = 'x-search';
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 80;
export const SEARCH_LIMIT = 10;
export const SEARCH_NOT_READY = "Search isn't ready yet.";

const no = (status, code, message) => ({ ok: false, error: { status, code, message, field: 'q' } });

// What was searched for: { ok, value } or { ok: false, error }. raw is the header as sent (URI-encoded); inAddress
// says whether the address carried a query too, which is refused so it never becomes a habit.
export function readSearch(raw, inAddress = false) {
  if (inAddress) return no(400, 'search_in_address', 'Send a search in the request, never in the address.');
  let s;
  try {
    s = decodeURIComponent(String(raw ?? ''));
  } catch {
    return no(400, 'invalid', 'This search could not be read. Type it again.');
  }
  const v = cleanLine(s);
  if (v === null) return no(400, 'invalid', 'This search could not be read. Type it again.');
  if (length(v) < SEARCH_MIN) return no(400, 'too_short', `Type at least ${SEARCH_MIN} letters or numbers.`);
  if (length(v) > SEARCH_MAX) return no(400, 'too_long', `Keep a search to ${SEARCH_MAX} characters.`);
  return { ok: true, value: v };
}

const int = (v) => (Number.isFinite(Number(v)) ? Math.max(Math.floor(Number(v)), 0) : 0);
const groupOf = (g, itemOf) => {
  const items = (Array.isArray(g?.items) ? g.items : []).map(itemOf);
  const total = Math.max(int(g?.total), items.length);
  return { total, more: total - items.length, items };
};

// What the screen needs to show each one, and the portal address it opens.
export function searchAnswerOf(d) {
  return {
    people: groupOf(d?.people, (p) => ({
      registration_id: p.registration_id,
      entrant_id: p.entrant_id,
      name: p.name,
      pass_code: p.pass_code ?? null,
      payment_status: p.payment_status,
      paid: p.payment_status === 'paid' || p.payment_status === 'comp' || p.payment_status === 'free',
      checked_in: p.checked_in === true,
      has_note: p.has_note === true,
      event: p.event ? { slug: p.event.slug, name: p.event.name, event_date: p.event.event_date } : null,
      open: p.event ? `#event/${p.event.slug}/signup/${p.registration_id}` : null,
    })),
    messages: groupOf(d?.messages, (m) => ({
      id: m.id,
      kind: m.kind,
      status: m.status,
      received_at: m.received_at,
      name: m.name ?? null,
      line: m.line ?? null,
      event_name: m.event_name ?? null,
      open: `#messages/all/${m.id}`,
    })),
    events: groupOf(d?.events, (e) => ({
      slug: e.slug, name: e.name, event_date: e.event_date, status: e.status, open: `#event/${e.slug}`,
    })),
    // Step 25 (0015): waitlist entries by name or address. Before 0015 the answer has none: an empty group.
    waitlist: groupOf(d?.waitlist, (w) => ({
      id: w.id,
      name: w.name,
      state: w.state,
      joined_at: w.joined_at ?? null,
      event: w.event ? { slug: w.event.slug, name: w.event.name, event_date: w.event.event_date } : null,
      open: w.event ? `#event/${w.event.slug}/waitlist` : null,
    })),
  };
}

// GET search (owners, staff), the words in the x-search header: people (from step 25 by their sign-up's note too),
// messages, events and (step 25) waitlist entries, at most 10 of each, with how many more there are. Never logged and
// never in an audit row; the log has the counts. 503 search_not_ready until 0013 is applied.
export async function search(ctx) {
  const q = readSearch(ctx.request.headers.get(SEARCH_HEADER), ctx.url.searchParams.has('q'));
  if (!q.ok) return errorResponse(q.error.status, q.error.code, q.error.message, q.error.field);
  let d;
  try {
    d = await ctx.deps.store.search(q.value, SEARCH_LIMIT);
  } catch (err) {
    if (missingFunction(err)) return errorResponse(503, 'search_not_ready', SEARCH_NOT_READY);
    return dbAnswer(ctx, err, 'search');
  }
  const out = searchAnswerOf(d);
  ctx.deps.log.info(`admin: search ${out.people.total} people, ${out.messages.total} messages, ${out.events.total} events, ${out.waitlist.total} on waitlists`);
  return json(200, out);
}
