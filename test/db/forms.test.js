// The forms' questions and the waiver (migration 0011) against the local stack: locked down (service_role may add a
// waiver wording and read it, never change or delete one), the _v2 functions save answers, the form version and the
// waiver, sign-ups with the same wording share one row, the last spot still goes to one sign-up, the step 14 functions
// still save what they saved before, site_form_version answers the version rules, and site_changed_keys counts forms as
// one key, as countChanges does. Calls go through lib/db.js with the secret key, as /api/register and /api/message do.
// Every site version is removed before and after, so the browser tests that follow start with nothing published.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { skip, rows, value, run, lit, uid, actors, makeEvent, cleanup, refusal, anonClient } from './helpers.js';
import { defaultDocument } from '../../lib/site/default.js';
import { countChanges } from '../../lib/site/schema.js';
import { waiverOf, waiverSha, resolveFormVersion } from '../../lib/forms.js';

const { db } = skip ? {} : await import('../../lib/db.js');
const { supabaseStore } = skip ? {} : await import('../../lib/admin/store.js');
const { readFormVersion, versionExists } = skip ? {} : await import('../../lib/form-store.js');

const NEW_FUNCTIONS = ['register_signup_v2', 'submit_message_v2', 'site_form_version', 'admin_waiver'];
const KEPT_FUNCTIONS = ['admin_registration_json', 'message_for_notice', 'admin_list_messages', 'site_changed_keys'];
// Step 14's calls, kept by 0011 as thin wrappers over their _v2 and dropped by 0012 (step 19).
const DROPPED_FUNCTIONS = ['register_signup', 'submit_message'];

const clearSite = () => {
  if (!skip) run('delete from public.site_versions;');
};
before(clearSite);
after(() => {
  clearSite();
  cleanup();
});

/** A waiver wording made for one test: its words carry dbt- so cleanup() takes the row away. */
function wording(tag = uid()) {
  const title = `dbt-${tag} Waiver and release`;
  const text = `I take part in the dbt-${tag} event at my own risk.`;
  const full = `The full waiver for dbt-${tag}.\n\nEvery word of it.`;
  return { sha256: waiverSha(title, text, full), title, text, full };
}

const SHIRT = { id: 'shirt', label: 'T-shirt size', type: 'choice', value: 'size-m', shown: 'M' };
const HEARD = { id: 'heard', label: 'How did you hear about us?', type: 'short', value: 'A friend', shown: 'A friend' };

/** register_signup_v2's arguments, as api/register.js sends them: adults by name, each with their answers. */
function signupV2(slug, { people = [['Forms Adult', [SHIRT]]], answers = [HEARD], version = 3, waiver = wording(), total = 2000 * people.length } = {}) {
  return {
    p_request_id: randomUUID(), p_event_slug: slug,
    p_entrants: people.map(([name, a]) => ({ full_name: name, division: 'adult', answers: a })),
    p_contact_email: `forms.${uid()}@example.com`, p_contact_phone: null, p_news_opt_in: false,
    p_waiver_signed_name: people[0][0], p_guardian_confirmed: false, p_photo_permission: true, p_privacy_note: null,
    p_pass_code: `SC-F${uid().slice(0, 3).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}-${uid().slice(0, 4).toUpperCase()}`,
    p_total_cents: total, p_payment_status: total ? 'unpaid' : 'free',
    p_answers: answers, p_form_version: version, p_waiver: waiver,
  };
}

/** submit_message_v2's arguments, as api/message.js sends them. */
function messageV2(kind, { answers = [HEARD], version = 3, slug = null, details = {}, body = 'Hello from the database tests.' } = {}) {
  return {
    p_request_id: randomUUID(), p_kind: kind, p_event_slug: slug, p_from_name: 'Forms Sender',
    p_from_email: `sender.${uid()}@example.com`, p_from_phone: null, p_body: body, p_details: details,
    p_answers: answers, p_form_version: version,
  };
}

const withQuestion = (q) => {
  const doc = defaultDocument();
  doc.forms.signup.questions = [q];
  return doc;
};
// A question the validator passes, as the Editor would make it.
const QUESTION = { id: 'shirt', label: 'T-shirt size', type: 'choice', required: true, ask: 'person', people: 'everyone', events: [],
  options: [{ id: 'size-s', label: 'S' }, { id: 'size-m', label: 'M' }, { id: 'size-l', label: 'L' }] };

test('0011 is in place after 0010: waiver_texts, the answers columns and the functions, all locked down', { skip }, async () => {
  assert.equal(value(`select relrowsecurity from pg_class where oid = 'public.waiver_texts'::regclass`), 't');
  assert.equal(value(`select count(*) from pg_policies where schemaname = 'public' and tablename = 'waiver_texts'`), '0');
  for (const role of ['anon', 'authenticated']) {
    assert.equal(value(`select has_table_privilege('${role}', 'public.waiver_texts', 'select, insert, update, delete, truncate, references, trigger')`), 'f', role);
  }
  // service_role may read a wording and add one, and nothing else: rows are only ever added.
  const priv = (p) => value(`select has_table_privilege('service_role', 'public.waiver_texts', '${p}')`);
  assert.deepEqual(['select', 'insert', 'update', 'delete', 'truncate'].map(priv), ['t', 't', 'f', 'f', 'f']);
  // The new columns, with defaults that let step 14's inserts go on as before (from step 25 the waitlist has a form_version of its own).
  const cols = rows(`select table_name || '.' || column_name || ' ' || coalesce(column_default, 'no default') from information_schema.columns
                      where table_schema = 'public' and table_name in ('entrants', 'messages', 'registrations')
                        and column_name in ('answers', 'form_version', 'waiver_id', 'waiver_version') order by 1`).map((r) => r[0]);
  assert.deepEqual(cols, [
    "entrants.answers '[]'::jsonb", 'messages.answers \'[]\'::jsonb', 'messages.form_version no default',
    "registrations.answers '[]'::jsonb", 'registrations.form_version no default', 'registrations.waiver_id no default', 'registrations.waiver_version no default',
  ]);
  const fns = rows(`select p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'),
                           has_function_privilege('service_role', p.oid, 'execute'), p.prosecdef, array_to_string(p.proconfig, ',')
                      from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`);
  for (const name of [...NEW_FUNCTIONS, ...KEPT_FUNCTIONS]) {
    const mine = fns.filter((r) => r[0] === name);
    assert.equal(mine.length, 1, `${name}: exactly one`);
    assert.deepEqual(mine[0].slice(1), ['f', 'f', 't', 'f', 'search_path=""'], `${name}: service_role only, security invoker, empty search_path`);
  }
  for (const name of DROPPED_FUNCTIONS) assert.equal(fns.filter((r) => r[0] === name).length, 0, `${name}: dropped by 0012`);
  // admin_list_messages keeps its arguments.
  const args = Object.fromEntries(rows(`select p.proname, pg_get_function_identity_arguments(p.oid) from pg_proc p
                                          where p.pronamespace = 'public'::regnamespace and p.proname in ('admin_list_messages')`));
  assert.equal(args.admin_list_messages, 'p_before_created_at timestamp with time zone, p_before_id uuid, p_limit integer');

  const anon = anonClient();
  assert.equal((await anon.from('waiver_texts').select('*').limit(1)).error?.code, '42501');
  // Each called with its arguments' names, so the REST API finds it and asks Postgres, which refuses.
  const named = Object.fromEntries(rows(`select p.proname, array_to_string(p.proargnames, ',') from pg_proc p
                                           where p.pronamespace = 'public'::regnamespace and p.proname in (${NEW_FUNCTIONS.map(lit).join(', ')})`));
  for (const fn of NEW_FUNCTIONS) {
    const r = await anon.rpc(fn, Object.fromEntries(named[fn].split(',').map((a) => [a, null])));
    assert.equal(r.error?.code, '42501', fn);
  }
});

test('service_role adds a waiver wording and reads it, and can never change or delete one', { skip }, async () => {
  const w = wording();
  const added = await db().from('waiver_texts').insert({ sha256: w.sha256, title: w.title, text: w.text, full_text: w.full }).select('id').single();
  assert.equal(added.error, null);
  const id = added.data.id;
  const read = await db().from('waiver_texts').select('title').eq('id', id).single();
  assert.equal(read.data.title, w.title);
  const changed = await db().from('waiver_texts').update({ text: 'Different words' }).eq('id', id);
  assert.equal(changed.error?.code, '42501', 'update was not refused');
  const deleted = await db().from('waiver_texts').delete().eq('id', id);
  assert.equal(deleted.error?.code, '42501', 'delete was not refused');
  assert.equal(value(`select text from public.waiver_texts where id = ${lit(id)}`), w.text, 'the words are as they were added');
  // The table's own checks.
  assert.throws(() => run(`insert into public.waiver_texts (sha256, title, text, full_text) values ('not-a-sha', 't', 'x', 'y');`), /waiver_texts_sha256_check/);
  assert.throws(() => run(`insert into public.waiver_texts (sha256, title, text, full_text) values (${lit(w.sha256)}, 't', 'x', 'y');`), /waiver_texts_sha256_key/);
});

test('register_signup_v2 saves the answers, the form version and the waiver; the portal reads them back', { skip }, async () => {
  const ev = makeEvent({ capacity: 20 });
  const w = wording();
  const args = signupV2(ev.slug, { people: [['Ana Forms', [SHIRT]], ['Ben Forms', [{ ...SHIRT, value: 'size-l', shown: 'L' }]]], waiver: w, version: 7 });
  const { data, error } = await db().rpc('register_signup_v2', args);
  assert.equal(error, null);
  assert.equal(data.people, 2);
  assert.equal(data.total_cents, 4000, 'a question never changes a price');
  const [[answers, version, waiverVersion, waiverId]] = rows(`select answers::text, form_version, waiver_version, waiver_id from public.registrations where id = ${lit(data.registration_id)}`);
  assert.deepEqual(JSON.parse(answers), [HEARD]);
  assert.equal(version, '7');
  assert.equal(waiverVersion, '7');
  assert.deepEqual(rows(`select full_name, answers->0->>'shown' from public.entrants where registration_id = ${lit(data.registration_id)} order by seq`),
    [['Ana Forms', 'M'], ['Ben Forms', 'L']]);
  // As JSON: psql's rows are split at line breaks, and the full text has some.
  assert.deepEqual(JSON.parse(value(`select json_build_array(title, text, full_text, sha256) from public.waiver_texts where id = ${lit(waiverId)}`)), [w.title, w.text, w.full, w.sha256]);

  const store = supabaseStore();
  const detail = await store.eventDetail(ev.slug);
  const reg = detail.registrations.find((r) => r.id === data.registration_id);
  assert.deepEqual(reg.answers, [HEARD]);
  assert.equal(reg.form_version, 7);
  assert.deepEqual(reg.waiver, { id: waiverId, version: 7 });
  assert.deepEqual(reg.people.map((p) => p.answers[0].value), ['size-m', 'size-l']);
  const words = await store.waiver(waiverId);
  assert.deepEqual({ title: words.title, text: words.text, full: words.full, sha256: words.sha256 }, { title: w.title, text: w.text, full: w.full, sha256: w.sha256 });
  assert.ok(words.first_used_at);
  assert.equal(await store.waiver('00000000-0000-4000-8000-000000000000'), null);

  // A replay answers the saved sign-up and saves nothing again, whatever it carries.
  const again = await db().rpc('register_signup_v2', { ...args, p_answers: [], p_waiver: wording() });
  assert.equal(again.data.replayed, true);
  assert.equal(again.data.registration_id, data.registration_id);
  assert.equal(value(`select count(*) from public.registrations where event_id = ${lit(ev.id)}`), '1');
  assert.deepEqual(JSON.parse(value(`select answers::text from public.registrations where id = ${lit(data.registration_id)}`)), [HEARD]);
});

test('two sign-ups that accepted the same wording share one waiver row; a changed word makes a new one', { skip }, async () => {
  const a = makeEvent();
  const b = makeEvent();
  const w = wording();
  const one = await db().rpc('register_signup_v2', signupV2(a.slug, { waiver: w, version: 4 }));
  const two = await db().rpc('register_signup_v2', signupV2(b.slug, { waiver: w, version: 5 }));
  assert.equal(one.error, null);
  assert.equal(two.error, null);
  const ids = rows(`select waiver_id, waiver_version from public.registrations where id in (${lit(one.data.registration_id)}, ${lit(two.data.registration_id)}) order by waiver_version`);
  assert.equal(ids[0][0], ids[1][0], 'one row for one wording');
  assert.deepEqual(ids.map((r) => r[1]), ['4', '5'], 'each sign-up keeps the version it saw');
  assert.equal(value(`select count(*) from public.waiver_texts where sha256 = ${lit(w.sha256)}`), '1');

  const changed = { ...w, full: `${w.full} One word more.` };
  changed.sha256 = waiverSha(changed.title, changed.text, changed.full);
  const three = await db().rpc('register_signup_v2', signupV2(a.slug, { waiver: changed, version: 6 }));
  assert.notEqual(value(`select waiver_id from public.registrations where id = ${lit(three.data.registration_id)}`), ids[0][0]);

  // Sign-ups that bring a new wording at the same moment, on different events (so nothing else holds them apart),
  // all end with the one row.
  const raced = wording();
  const events = [makeEvent(), makeEvent(), makeEvent(), makeEvent()];
  const answers = await Promise.all(events.map((e) => db().rpc('register_signup_v2', signupV2(e.slug, { waiver: raced }))));
  assert.deepEqual(answers.map((r) => r.error), [null, null, null, null]);
  assert.equal(value(`select count(*) from public.waiver_texts where sha256 = ${lit(raced.sha256)}`), '1');
  assert.equal(value(`select count(distinct waiver_id) from public.registrations where id in (${answers.map((r) => lit(r.data.registration_id)).join(', ')})`), '1');

  // The heading carries the event's name, so one version's waiver on two events is two wordings.
  const doc = defaultDocument();
  assert.notEqual(waiverOf(doc, 'Sunset Circuit: Jan 16').sha256, waiverOf(doc, 'Sunset Circuit: Feb 20').sha256);
});

test('the refusals: answers that are not a list or over 32 KB, a bad waiver, a negative version; nothing saved', { skip }, async () => {
  const ev = makeEvent();
  const cases = [
    { p_answers: { not: 'a list' } },
    { p_answers: [{ id: 'long', value: 'x'.repeat(33 * 1024) }] },
    { p_entrants: [{ full_name: 'Bad Answers', division: 'adult', answers: 'not a list' }] },
    { p_waiver: { sha256: 'short', title: 't', text: 'x', full: 'y' } },
    { p_waiver: { sha256: 'a'.repeat(64), title: 't', text: 'x' } },
    { p_form_version: -1 },
  ];
  for (const c of cases) {
    assert.equal(await refusal(db().rpc('register_signup_v2', { ...signupV2(ev.slug), ...c }).then((r) => { if (r.error) throw r.error; return r; })), 'invalid_signup', JSON.stringify(c).slice(0, 60));
  }
  assert.equal(value(`select count(*) from public.registrations where event_id = ${lit(ev.id)}`), '0');
});

test('five sign-ups with answers for the last spot: exactly one wins, the others are told the event is full', { skip }, async () => {
  const ev = makeEvent({ capacity: 1 });
  const w = wording();
  const answers = await Promise.all([1, 2, 3, 4, 5].map((i) => db().rpc('register_signup_v2', signupV2(ev.slug, { people: [[`Racer ${i}`, [SHIRT]]], waiver: w }))));
  assert.equal(answers.filter((a) => !a.error).length, 1, 'one sign-up is saved');
  assert.deepEqual(answers.filter((a) => a.error).map((a) => a.error.message), ['event_full', 'event_full', 'event_full', 'event_full']);
  assert.equal(value(`select count(*) from public.entrants where event_id = ${lit(ev.id)}`), '1');
  assert.equal(value(`select count(*) from public.waiver_texts where sha256 = ${lit(w.sha256)}`), '1');
});

test('0012: register_signup and submit_message are gone; their _v2 with no answers save what they saved', { skip }, async () => {
  // Gone, every overload, and the REST API no longer finds them.
  assert.equal(value(`select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('register_signup', 'submit_message')`), '0');
  const ev = makeEvent();
  const v2 = signupV2(ev.slug);
  const old = Object.fromEntries(Object.entries(v2).filter(([k]) => !['p_answers', 'p_form_version', 'p_waiver'].includes(k)));
  const gone = await db().rpc('register_signup', old);
  assert.equal(gone.data, null);
  assert.equal(gone.error?.code, 'PGRST202', 'not found');
  const msg = messageV2('contact');
  const oldMsg = Object.fromEntries(Object.entries(msg).filter(([k]) => !['p_answers', 'p_form_version'].includes(k)));
  assert.equal((await db().rpc('submit_message', oldMsg)).error?.code, 'PGRST202');
  assert.equal(value(`select count(*) from public.registrations where request_id = ${lit(old.p_request_id)}`), '0', 'nothing saved');

  // What the old calls saved, through the one copy left: no answers, no version, no waiver.
  const none = { ...old, p_entrants: old.p_entrants.map(({ answers, ...e }) => e), p_answers: [], p_form_version: null, p_waiver: null };
  const { data, error } = await db().rpc('register_signup_v2', none);
  assert.equal(error, null);
  assert.deepEqual(Object.keys(data).sort(), ['adults', 'capacity', 'event_slug', 'going', 'pass_code', 'payment_status', 'people', 'registration_id', 'replayed', 'spots_left', 'total_cents', 'youth']);
  assert.deepEqual(rows(`select answers::text, coalesce(form_version::text, 'null'), coalesce(waiver_id::text, 'null'), coalesce(waiver_version::text, 'null')
                           from public.registrations where id = ${lit(data.registration_id)}`), [['[]', 'null', 'null', 'null']]);
  assert.equal(value(`select answers::text from public.entrants where registration_id = ${lit(data.registration_id)}`), '[]');
  const replay = await db().rpc('register_signup_v2', none);
  assert.equal(replay.data.replayed, true);
  assert.equal(await refusal(db().rpc('register_signup_v2', { ...none, p_request_id: randomUUID(), p_event_slug: 'dbt-none' }).then((r) => { if (r.error) throw r.error; })), 'event_not_found');

  const m = await db().rpc('submit_message_v2', { ...oldMsg, p_answers: [], p_form_version: null });
  assert.equal(m.error, null);
  assert.deepEqual(Object.keys(m.data).sort(), ['kind', 'message_id', 'notice', 'replayed']);
  assert.deepEqual(rows(`select answers::text, coalesce(form_version::text, 'null') from public.messages where id = ${lit(m.data.message_id)}`), [['[]', 'null']]);
  assert.equal((await db().rpc('submit_message_v2', { ...oldMsg, p_answers: [], p_form_version: null })).data.replayed, true);
  run(`delete from public.messages where id = ${lit(m.data.message_id)};`);
});

test('submit_message_v2 saves a message\'s answers and version; Messages and the notice carry them; a claim takes neither', { skip }, async () => {
  const ev = makeEvent();
  const store = supabaseStore();
  const ids = [];
  try {
    for (const [kind, extra] of [['contact', {}], ['booking', {}], ['volunteer', { slug: ev.slug, details: { role: 'water' } }]]) {
      const { data, error } = await db().rpc('submit_message_v2', messageV2(kind, { ...extra, version: 9 }));
      assert.equal(error, null, kind);
      ids.push(data.message_id);
      assert.deepEqual(data.notice.answers, [HEARD], `${kind}: the notice carries the answers`);
      const [[saved, version]] = rows(`select answers::text, form_version from public.messages where id = ${lit(data.message_id)}`);
      assert.deepEqual(JSON.parse(saved), [HEARD]);
      assert.equal(version, '9');
    }
    const list = await store.listMessages(null, null, 101);
    for (const id of ids) assert.deepEqual(list.find((m) => m.id === id).answers, [HEARD]);

    const claim = { ...messageV2('claim', { body: null, details: { result_id: randomUUID() } }), p_from_email: null };
    assert.equal(await refusal(db().rpc('submit_message_v2', claim).then((r) => { if (r.error) throw r.error; })), 'invalid_message');
    assert.equal(await refusal(db().rpc('submit_message_v2', { ...claim, p_answers: [] }).then((r) => { if (r.error) throw r.error; })), 'invalid_message', 'a claim carries no version');
    assert.equal(await refusal(db().rpc('submit_message_v2', { ...messageV2('contact'), p_answers: 'no' }).then((r) => { if (r.error) throw r.error; })), 'invalid_message');
  } finally {
    if (ids.length) run(`delete from public.messages where id in (${ids.map(lit).join(', ')});`);
  }
});

test('removing a sign-up takes its answers with it, and the audit row holds none of them', { skip }, async () => {
  const { owner } = actors();
  const ev = makeEvent();
  const secret = { id: 'heard', label: 'How did you hear about us?', type: 'short', value: 'Zebra newsletter', shown: 'Zebra newsletter' };
  const { data } = await db().rpc('register_signup_v2', signupV2(ev.slug, { people: [['Removed Forms', [{ ...secret, id: 'p' }]]], answers: [secret] }));
  const r = await supabaseStore().removeRegistration(owner, { registrationId: data.registration_id, reason: 'Database test', expected: 'unpaid' });
  assert.equal(r.removed.id, data.registration_id);
  assert.equal(value(`select count(*) from public.registrations where answers::text like '%Zebra%'`), '0');
  assert.equal(value(`select count(*) from public.entrants where answers::text like '%Zebra%'`), '0');
  assert.equal(value(`select count(*) from public.audit_log where details::text like '%Zebra%' or details::text like '%hear about%'`), '0');
});

test('site_form_version: the live version, an earlier one with when it stopped, 0, and null for drafts and unknown numbers', { skip }, async () => {
  clearSite();
  const { owner } = actors();
  const store = supabaseStore();
  const call = async (n) => {
    const { data, error } = await db().rpc('site_form_version', { p_number: n });
    assert.equal(error, null);
    return data;
  };
  // Nothing published: the default document is live, with no end.
  assert.deepEqual(await call(null), { number: 0, doc: null, published_at: null, live_until: null });
  assert.deepEqual(await call(0), { number: 0, doc: null, published_at: null, live_until: null });
  assert.equal(await call(1), null);

  const one = await store.siteSave(owner, { doc: withQuestion(QUESTION), updatedAt: null, note: null });
  assert.equal(await call(one.draft.number), null, 'a draft is never answered against');
  assert.equal(await versionExists(one.draft.number), true);
  const p1 = await store.sitePublish(owner, { id: one.draft.id, updatedAt: one.draft.updated_at });
  assert.equal(p1.published, true);
  const live = await call(null);
  assert.equal(live.number, one.draft.number);
  assert.equal(live.live_until, null);
  assert.deepEqual(live.doc.forms.signup.questions, [QUESTION]);
  const zero = await call(0);
  assert.equal(zero.live_until, live.published_at, 'the default document stopped being live at the first publish');

  const two = await store.siteSave(owner, { doc: withQuestion({ ...QUESTION, label: 'Shirt size' }), updatedAt: null, note: null });
  await store.sitePublish(owner, { id: two.draft.id, updatedAt: two.draft.updated_at });
  const earlier = await call(one.draft.number);
  const now = await call(null);
  assert.equal(now.number, two.draft.number);
  assert.equal(earlier.live_until, now.published_at);
  assert.equal(await call(9999), null);
  assert.equal(await versionExists(9999), false);

  // lib/forms.js with the database's reads: the live version and one live within 24 hours pass; an older one, a draft
  // and an unknown number do not.
  const reads = { read: readFormVersion, exists: versionExists };
  const until = Date.parse(earlier.live_until);
  const ok = await resolveFormVersion(one.draft.number, { ...reads, now: until + 60 * 60 * 1000 });
  assert.equal(ok.ok, true);
  assert.equal(ok.number, one.draft.number);
  assert.equal(ok.doc.forms.signup.questions[0].label, 'T-shirt size', 'checked against the questions that version asked');
  assert.equal((await resolveFormVersion(one.draft.number, { ...reads, now: until + 25 * 60 * 60 * 1000 })).error.code, 'form_changed');
  assert.equal((await resolveFormVersion(null, reads)).number, two.draft.number, 'none sent: the version live now');
  assert.equal((await resolveFormVersion(0, { ...reads, now: until + 25 * 60 * 60 * 1000 })).error.code, 'form_changed');
  const draft = await store.siteSave(owner, { doc: defaultDocument(), updatedAt: null, note: null });
  assert.equal((await resolveFormVersion(draft.draft.number, reads)).error.code, 'preview_only');
  assert.equal((await resolveFormVersion(9999, reads)).error.code, 'form_changed');
  clearSite();
});

test('site_changed_keys counts forms as one key, as countChanges does', { skip }, () => {
  const base = defaultDocument();
  const asked = withQuestion(QUESTION);
  const more = withQuestion(QUESTION);
  more.forms.contact.questions = [{ id: 'topic', label: 'Topic', type: 'short', required: false }];
  more.words['hero.title'] = 'A new line';
  const sql = (a, b) => Number(value(`select public.site_changed_keys(${lit(JSON.stringify(a))}::jsonb, ${lit(JSON.stringify(b))}::jsonb)`));
  for (const [a, b] of [[base, asked], [base, more], [asked, more], [base, base], [null, asked]]) {
    assert.equal(sql(a, b), countChanges(a, b), `${countChanges(a, b)} keys`);
  }
  assert.equal(countChanges(base, asked), 1);
  assert.equal(countChanges(base, more), 2);
});
