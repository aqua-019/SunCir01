// The winners' episode (step 41, 0019_episodes.sql) against the local stack, through the portal's own store and the
// public client's functions: both columns or neither, https and the lengths, setting and clearing with its audit row,
// what moves updated_at, who may run the functions, and the public answers for a listed event and a draft.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip, rows, value, run, lit, actors, makeEvent, cleanup, refusal, anonClient } from './helpers.js';
import { supabaseStore } from '../../lib/admin/store.js';
import { readPublicResults } from '../../api/results.js';
import { publicResultsOf, resultsScreenOf } from '../../lib/results.js';
import { publicEvents } from '../../lib/events.js';
import { db } from '../../lib/db.js';

const store = skip ? null : supabaseStore();
const URL_A = 'https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk';
const URL_B = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

after(() => { if (!skip) cleanup(); });

const saved = (e) => rows(`select coalesce(episode_title, '-'), coalesce(episode_url, '-') from public.events where id = ${lit(e.id)}`)[0];
const put = (e, title, url) => run(`update public.events set episode_title = ${lit(title)}, episode_url = ${lit(url)} where id = ${lit(e.id)};`);
const breaks = (fn, constraint) => assert.throws(fn, (err) => String(err.stderr).includes(`"${constraint}"`), constraint);
const result = (e, name, seconds) => run(`insert into public.results (event_id, challenge, name, value) values (${lit(e.id)}, 'run', ${lit(name)}, ${seconds});`);
const publish = (e) => run(`update public.events set results_published_at = now() where id = ${lit(e.id)};`);

test('0019: an event has both a title and a link or neither; the link is https; the lengths hold', { skip }, () => {
  const e = makeEvent();
  assert.deepEqual(saved(e), ['-', '-'], 'none to begin with');
  breaks(() => put(e, 'Alone', null), 'events_episode_both_check');
  breaks(() => put(e, null, URL_A), 'events_episode_both_check');
  breaks(() => put(e, 'Plain http', URL_A.replace('https', 'http')), 'events_episode_url_check');
  breaks(() => put(e, 'A space', 'https://open.spotify.com/a b'), 'events_episode_url_check');
  breaks(() => put(e, 'Too long', `https://open.spotify.com/${'a'.repeat(276)}`), 'events_episode_url_check');
  breaks(() => put(e, '', URL_A), 'events_episode_title_check');
  breaks(() => put(e, ' padded', URL_A), 'events_episode_title_check');
  breaks(() => put(e, 'x'.repeat(121), URL_A), 'events_episode_title_check');
  breaks(() => put(e, 'two\nlines', URL_A), 'events_episode_title_check');
  put(e, 'x'.repeat(120), `https://open.spotify.com/${'a'.repeat(275)}`);
  assert.equal(value(`select char_length(episode_url) from public.events where id = ${lit(e.id)}`), '300');
  put(e, null, null);
  assert.deepEqual(saved(e), ['-', '-']);
});

test('admin_event_episode: sets, changes and clears it, answers the Results screen, and audits codes only', { skip }, async () => {
  const { owner, staff } = actors();
  const e = makeEvent({ status: 'draft' });
  const set = (actor, title, url) => store.setEpisode(actor, { event: e.slug, title, url });
  const audit = () => rows(`select action, staff_id, target_type, target_id, details from public.audit_log where target_id = ${lit(e.id)} and action like 'episode%' order by created_at desc, id limit 1`)[0];

  let r = await set(staff, 'The December winners', URL_A);
  assert.equal(r.changed, true);
  assert.deepEqual(resultsScreenOf(r.results).event.episode, { title: 'The December winners', url: URL_A });
  assert.deepEqual(audit().slice(0, 4), ['episode_set', staff, 'event', e.id]);
  assert.deepEqual(JSON.parse(audit()[4]), { event: e.slug, fields: ['title', 'url'] });
  assert.equal((await set(staff, 'The December winners', URL_A)).changed, false, 'the same again changes nothing');
  assert.equal(value(`select count(*) from public.audit_log where target_id = ${lit(e.id)} and action like 'episode%'`), '1');

  r = await set(owner, 'The December winners', URL_B);
  assert.deepEqual(r.results.event.episode, { title: 'The December winners', url: URL_B });
  assert.deepEqual(JSON.parse(audit()[4]), { event: e.slug, fields: ['url'] });

  r = await set(staff, null, null);
  assert.equal(r.results.event.episode, null);
  assert.equal(audit()[0], 'episode_removed');
  assert.deepEqual(saved(e), ['-', '-']);
  // Activity reads both, with the event and the codes
  const seen = (await store.activity({ event: e.slug, limit: 10 })).rows.map((x) => [x.action, x.event_slug]);
  assert.deepEqual(seen.slice(0, 1), [['episode_removed', e.slug]]);
});

test('admin_event_episode refuses one without the other, a link that is not https, the lengths, an unknown event and a stranger', { skip }, async () => {
  const { staff } = actors();
  const e = makeEvent();
  const set = (title, url, slug = e.slug, actor = staff) => refusal(store.setEpisode(actor, { event: slug, title, url }));
  assert.equal(await set('Alone', null), 'invalid_episode');
  assert.equal(await set(null, URL_A), 'invalid_episode');
  assert.equal(await set('Http', 'http://open.spotify.com/episode/1'), 'invalid_episode');
  assert.equal(await set('x'.repeat(121), URL_A), 'invalid_episode');
  assert.equal(await set('Long', `https://open.spotify.com/${'a'.repeat(276)}`), 'invalid_episode');
  assert.equal(await set('Fine', URL_A, 'dbt-none'), 'event_not_found');
  assert.equal(await set('Fine', URL_A, e.slug, '11111111-1111-4111-8111-111111111111'), 'not_on_team');
  assert.deepEqual(saved(e), ['-', '-'], 'a refusal changes nothing');
});

test('updated_at stays with the event\'s details: the episode does not move it, a new name does', { skip }, async () => {
  const { staff } = actors();
  const e = makeEvent();
  const at = () => value(`select updated_at from public.events where id = ${lit(e.id)}`);
  await store.setEpisode(staff, { event: e.slug, title: 'The winners', url: URL_A });
  assert.equal(at(), e.updated_at);
  run(`update public.events set results_published_at = now() where id = ${lit(e.id)};`);
  assert.equal(at(), e.updated_at, 'nor does publishing');
  run(`update public.events set name = 'Renamed' where id = ${lit(e.id)};`);
  assert.notEqual(at(), e.updated_at);
});

test('the public answers: a listed event with one carries { title, url }; one without has no key; a draft is not there', { skip }, async () => {
  const { staff } = actors();
  const on = makeEvent({ event_date: '2024-03-02', status: 'past' });
  const without = makeEvent({ event_date: '2024-03-03', status: 'past' });
  const quiet = makeEvent({ event_date: '2024-03-04', status: 'past' });
  const draft = makeEvent({ event_date: '2024-03-05', status: 'draft' });
  const next = makeEvent();
  const bare = makeEvent();
  for (const e of [on, without, quiet, draft]) result(e, 'Test A.', 80);
  for (const e of [on, without, draft]) publish(e);
  for (const e of [on, quiet, draft, next]) await store.setEpisode(staff, { event: e.slug, title: `Winners of ${e.slug}`, url: URL_A });

  const raw = await readPublicResults();
  const board = publicResultsOf(raw).events;
  const of = (list, e) => list.find((x) => x.slug === e.slug);
  assert.deepEqual(of(board, on).episode, { title: `Winners of ${on.slug}`, url: URL_A });
  assert.equal('episode' in of(raw.events, without), false);
  assert.equal('episode' in of(board, without), false);
  assert.equal(of(board, quiet), undefined, 'results not published: not on the board');
  assert.equal(of(board, draft), undefined, 'a draft is never there');

  const { data, error } = await db().rpc('list_public_events');
  assert.equal(error, null);
  const events = publicEvents(data);
  assert.deepEqual(of(events, next).episode, { title: `Winners of ${next.slug}`, url: URL_A });
  assert.ok(data.every((x) => 'episode' in x), 'the table has the column');
  assert.ok(!('episode' in of(events, bare)));
});

test('0019: service_role only, security invoker, an empty search_path; events keeps RLS on with no policy', { skip }, async () => {
  const names = ['admin_event_episode', 'admin_results', 'public_results', 'list_public_events', 'events_touch_updated_at'];
  const fns = rows(`select p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'),
                           has_function_privilege('service_role', p.oid, 'execute'), p.prosecdef, array_to_string(p.proconfig, ',')
                      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (${names.map(lit).join(', ')})`);
  assert.deepEqual(fns.map((f) => f[0]).sort(), [...names].sort(), 'one of each');
  for (const f of fns) assert.deepEqual(f.slice(1), ['f', 'f', 't', 'f', 'search_path=""'], f[0]);
  assert.equal(value(`select relrowsecurity from pg_class where oid = 'public.events'::regclass`), 't');
  assert.equal(value(`select count(*) from pg_policies where schemaname = 'public' and tablename = 'events'`), '0');
  for (const role of ['anon', 'authenticated']) {
    for (const p of ['select', 'update']) assert.equal(value(`select has_column_privilege('${role}', 'public.events', 'episode_url', '${p}')`), 'f', `${role} ${p}`);
  }
  const { error } = await anonClient().rpc('admin_event_episode', { p_actor: null, p_event_slug: 'x', p_title: null, p_url: null });
  assert.ok(error, 'the publishable key cannot call it');
});
