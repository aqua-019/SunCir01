// Event day at the door (step 24): GET walkup and POST walkup, for owners and staff. The door screen itself
// (public/admin/portal-door.js) reads GET event and checks people in through POST checkin and POST payment, as the
// event's Sign-ups part does; only adding a walk-up needs routes of its own.
//
// GET walkup?event=<slug>: what the walk-up form asks, as the public sign-up asks it: the event (its name, fees and
// status), the site version live now, that version's sign-up questions for the event, and its waiver for the event,
// word for word with its sha256 (lib/forms.js waiverOf, the public sign-up's), with the step 3 words the person reads
// as they sign. ready is false until migration 0014 is applied.
//
// POST walkup: one walk-up (lib/admin/walkups.js says what it reads). The price comes from the event row
// (lib/fees.js), never the body; the pass code is made here. admin_add_walk_up (0014) saves the sign-up through
// register_signup_v2, with its rules and its lock, then the payment and the check-in, in one transaction with one
// audit row. A repeated request_id answers the first walk-up. Then the pass email goes as it does at sign-up, with its
// QR code and, while it owes something and paying online is on, its pay link.
//
// GET pass?code=SC-XXXX-XXXX-XXXX: which event a pass code is for, when the door screen's box or camera reads a code that
// is not one of this event's: { event: { slug, name, event_date } }, or 404 "No sign-up has this pass code." Only a code
// of the site's shape (lib/passcode.js) is looked up; nothing about the sign-up is answered.
//
// Answers: 201 { ok, replayed: false, pass_code, registration, totals, email } saved; 200 the same with replayed: true;
// 400 a field (as the public form words it); 404 no such event; 409 event_full, event_not_open, form_changed,
// preview_only, request_conflict; 503 walkups_not_ready until 0014 is applied.
//
// Handlers for the table in lib/admin/routes.js, whose header says what each gets in ctx. Logs carry codes only:
// never an address, a name, an answer, a password, a token or a cookie.

import { json, errorResponse, codeOf } from '../../http.js';
import { readSlug, registrationOf, totalsOf } from '../entrants.js';
import { readWalkUp, methodFor, WALKUPS_NOT_READY } from '../walkups.js';
import { priceSignup } from '../../fees.js';
import { newPassCode, PASS_PATTERN } from '../../passcode.js';
import { readSiteVersion, resolveFormVersion, formQuestions, waiverOf } from '../../forms.js';
import { sendPassEmail } from '../../notify.js';
import { emailConfig } from '../../email.js';
import { siteUrl } from '../../paypal.js';
import { payingOnline, payLink } from '../../pay/online.js';
import { venueToday } from '../../../public/shared/rules.js';
import { NO_EVENT, dbAnswer, quietly, refused } from './shared.js';
import { dbCode, dbDetail } from '../store.js';

const ATTEMPTS = 3; // a pass code already taken, or an event row that changed between reading and locking

// The public sign-up's own words for what the person chooses (the news box, and step 3, which they read on the phone
// as they sign), from the same version.
const CONSENT_WORDS = {
  news: 'signup.step2.news',
  news_hint: 'signup.step2.news.hint',
  agree: 'signup.step3.agree',
  guardian: 'signup.step3.guardian',
  guardian_hint: 'signup.step3.guardian.hint',
  others: 'signup.step3.others',
  photo_title: 'signup.step3.photo.title',
  photo_text: 'signup.step3.photo.text',
  photo_kids: 'signup.step3.photo.kids',
  photo_agree: 'signup.step3.photo.agree',
  photo_me: 'signup.step3.photo.me',
  photo_me_and: 'signup.step3.photo.me_and',
  photo_hint: 'signup.step3.photo.hint',
  sig: 'signup.step3.sig',
  unnamed: 'signup.unnamed',
};

// PostgREST could not find admin_add_walk_up (PGRST202), or Postgres has no such function or column (42883, 42703):
// migration 0014 is not applied yet.
const notThere = (err) => ['PGRST202', '42883', '42703', 'PGRST204'].includes(err?.code);

const notReady = () => errorResponse(503, 'walkups_not_ready', WALKUPS_NOT_READY);

// The event a walk-up is for, or null for none (a draft is none, as on the public form).
async function eventFor(ctx, slug) {
  const e = await ctx.deps.store.walkUpEvent(slug);
  return e && e.status !== 'draft' ? e : null;
}

function eventOf(e) {
  return {
    slug: e.slug, name: e.name, status: e.status, kind: e.kind, event_date: e.event_date ?? null,
    fee_adult_cents: Number(e.fee_adult_cents) || 0, fee_youth_cents: Number(e.fee_youth_cents) || 0,
    capacity: e.capacity == null ? null : Number(e.capacity),
  };
}

// The questions of a version's sign-up form that this event asks (any ask, any division): the door screen picks them
// per person with SCRULES.questionsFor, as the public form does.
function questionsOf(doc, slug) {
  return formQuestions(doc, 'signup').filter((q) => q && (!Array.isArray(q.events) || !q.events.length || q.events.includes(slug)));
}

// ---------------------------------------------------------------- GET walkup

export async function walkUpForm(ctx) {
  const slug = readSlug(ctx.url.searchParams.get('event'), 'event');
  if (!slug.ok) return refused(slug);
  let event;
  let version;
  let ready = true;
  try {
    event = await eventFor(ctx, slug.value);
    if (!event) return errorResponse(404, 'not_found', NO_EVENT);
    version = await resolveFormVersion(null, { read: ctx.deps.store.formVersion, exists: ctx.deps.store.versionExists, kind: 'signup' });
  } catch (err) {
    return dbAnswer(ctx, err, 'walk-up form');
  }
  if (!version.ok) return errorResponse(version.status, version.error.code, version.error.message, version.error.field);
  await quietly(ctx, 'walk-ups ready', async () => {
    try {
      await ctx.deps.store.walkUpsReady?.();
    } catch (err) {
      if (notThere(err)) ready = false;
      else throw err;
    }
  });
  const words = (version.doc && version.doc.words) || {};
  return json(200, {
    ready,
    today: venueToday(new Date(ctx.deps.now())),
    event: eventOf(event),
    site_version: version.number,
    questions: questionsOf(version.doc, event.slug),
    waiver: waiverOf(version.doc, event.name),
    consent: Object.fromEntries(Object.entries(CONSENT_WORDS).map(([k, key]) => [k, String(words[key] ?? '')])),
  });
}

// ---------------------------------------------------------------- POST walkup

export async function addWalkUp(ctx) {
  const asked = readSiteVersion(ctx.body?.site_version);
  if (!asked.ok) return errorResponse(400, asked.error.code, asked.error.message, asked.error.field);
  let version;
  try {
    version = await resolveFormVersion(asked.value, { read: ctx.deps.store.formVersion, exists: ctx.deps.store.versionExists, kind: 'signup' });
  } catch (err) {
    return dbAnswer(ctx, err, 'walk-up');
  }
  if (!version.ok) return errorResponse(version.status, version.error.code, version.error.message, version.error.field);

  const r = readWalkUp(ctx.body, { form: { questions: formQuestions(version.doc, 'signup') } });
  if (!r.ok) return refused(r);
  const w = r.value;

  let event;
  let d;
  try {
    event = await eventFor(ctx, w.eventSlug);
    if (!event) return errorResponse(404, 'not_found', NO_EVENT);
    const waiver = waiverOf(version.doc, event.name);
    for (let attempt = 1; ; attempt++) {
      const price = priceSignup(event, w.people);
      try {
        d = await ctx.deps.store.addWalkUp(ctx.staff.id, {
          ...w, passCode: newPassCode(), totalCents: price.total_cents, paymentStatus: price.payment_status,
          formVersion: version.number, waiver, method: methodFor(price, w.paid),
        });
        break;
      } catch (err) {
        const code = dbCode(err);
        if (code === 'pass_code_taken' && attempt < ATTEMPTS) continue;
        if (code === 'price_changed' && attempt < ATTEMPTS) {
          event = await eventFor(ctx, w.eventSlug);
          if (!event) return errorResponse(404, 'not_found', NO_EVENT);
          continue;
        }
        throw err;
      }
    }
  } catch (err) {
    return refusedWalkUp(ctx, err, w);
  }

  // Saved. The pass email comes second and never changes whether the walk-up worked.
  const email = await passEmailFor(ctx, d);
  return json(d?.replayed ? 200 : 201, {
    ok: true,
    replayed: d?.replayed === true,
    pass_code: d?.pass_code ?? null,
    registration: registrationOf(d.registration),
    totals: totalsOf(d.totals),
    email,
  });
}

// A refusal from admin_add_walk_up, in the door's words. Full and not open are as the public form says them.
function refusedWalkUp(ctx, err, w) {
  if (notThere(err)) {
    ctx.deps.log.warn('admin: walk-up refused, 0014 not applied');
    return notReady();
  }
  const code = dbCode(err);
  if (code === 'event_full') {
    const left = Number.parseInt(dbDetail(err), 10) || 0;
    const n = w.people.length;
    return json(409, {
      error: {
        code: 'event_full',
        message: left === 0
          ? 'This event is full.'
          : `Only ${left} ${left === 1 ? 'spot is' : 'spots are'} left, and this walk-up has ${n} people.`,
        field: left === 0 ? null : 'people',
      },
      spots_left: left,
    });
  }
  if (code === 'event_not_open') {
    return errorResponse(409, 'event_not_open', dbDetail(err) === 'past'
      ? 'This event has already taken place.'
      : 'Sign-ups for this event are not open, so a walk-up cannot be added.');
  }
  if (code === 'price_changed') {
    return errorResponse(409, 'price_changed', 'The fees for this event changed just now. Press Add walk-up again.');
  }
  if (code === 'pass_code_taken') {
    return errorResponse(503, 'unavailable', 'The walk-up could not be saved just now. Press Add walk-up again.');
  }
  return dbAnswer(ctx, err, 'walk-up');
}

// The pass email, as /api/register sends it: 'sent', 'skipped' or 'failed'. Never throws.
async function passEmailFor(ctx, d) {
  const id = d?.registration_id;
  try {
    const data = await ctx.deps.store.passEmailDetails(id);
    if (!data) throw Object.assign(new Error('registration not found'), { code: 'registration_not_found' });
    const payUrl = await payUrlFor(ctx, id, d.registration);
    const config = emailConfig(ctx.deps.env);
    const r = await sendPassEmail(data, { payUrl, config, log: ctx.deps.log, sleep: ctx.deps.sleep, send: ctx.deps.sendEmail });
    return r.status;
  } catch (err) {
    ctx.deps.log.error('admin: walk-up pass email not attempted:', codeOf(err));
    return 'failed';
  }
}

// The pay link, while it owes something and paying online is on with SITE_URL set; otherwise null.
async function payUrlFor(ctx, id, reg) {
  const env = ctx.deps.env;
  if (!reg || reg.payment_status !== 'unpaid' || !(Number(reg.total_cents) > 0)) return null;
  if (!payingOnline(env) || !siteUrl(env)) return null;
  let tokens = null;
  await quietly(ctx, 'pay link', async () => { tokens = await ctx.deps.store.payTokens?.([id]); });
  const t = tokens && typeof tokens === 'object' ? tokens[id] : null;
  return typeof t === 'string' ? payLink(t, env) : null;
}

// ---------------------------------------------------------------- GET pass

export const NO_PASS = 'No sign-up has this pass code.';

export async function passEvent(ctx) {
  const code = String(ctx.url.searchParams.get('code') || '').trim().toUpperCase();
  if (!PASS_PATTERN.test(code)) return errorResponse(404, 'not_found', NO_PASS, 'code');
  let e;
  try {
    e = await ctx.deps.store.passEvent(code);
  } catch (err) {
    return dbAnswer(ctx, err, 'pass');
  }
  if (!e || e.status === 'draft') return errorResponse(404, 'not_found', NO_PASS, 'code');
  return json(200, { event: { slug: e.slug, name: e.name, event_date: e.event_date ?? null } });
}
