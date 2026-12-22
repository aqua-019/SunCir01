// Flyers (step 40, 0018_flyers.sql) against the local stack, through the portal's own store and the public client's
// function: the place's checks, one flyer per place, photos only and on an event only, the order and what leaves it,
// an item moved to another event, who may run the functions, public_media()'s flyers, and the open events without one.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip, rows, value, run, lit, uid, actors, makeEvent, cleanup, refusal } from './helpers.js';
import { supabaseStore } from '../../lib/admin/store.js';
import { readPublicMedia } from '../../api/media.js';
import { publicMediaOf } from '../../lib/media.js';

const store = skip ? null : supabaseStore();
const loose = []; // the photos on no event: cleanup() takes the ones on dbt- events

after(() => {
  if (skip) return;
  if (loose.length) run(`delete from public.media where id in (${loose.map(lit).join(', ')});`);
  cleanup();
});

/** A photo (or a video) saved straight into the table, on the event given or on none: ready and hidden, unless told otherwise. */
function makeItem(event, { kind = 'photo', status = 'ready', alt = null, visible = false } = {}) {
  const path = `media/${event ? event.slug : 'site'}/dbt-${uid()}`;
  const url = `https://dbtest.public.blob.vercel-storage.com/${path}`;
  const ext = kind === 'photo' ? 'jpg' : 'mp4';
  const ready = status === 'ready';
  const id = value(`insert into public.media (event_id, kind, status, visible, storage, file_pathname, file_url, file_type, file_bytes,
                                              thumb_pathname, thumb_url, thumb_bytes, width, height, alt, first_shown_at, event_position)
    values (${lit(event?.id)}, ${lit(kind)}, ${lit(status)}, ${visible}, 'blob', ${lit(`${path}.${ext}`)}, ${ready ? lit(`${url}.${ext}`) : 'null'},
            ${lit(kind === 'photo' ? 'image/jpeg' : 'video/mp4')}, 1000, ${lit(`${path}-thumb.jpg`)}, ${ready ? lit(`${url}-thumb.jpg`) : 'null'}, 100, 1200, 1600,
            ${lit(alt)}, ${visible ? 'now()' : 'null'},
            ${event && ready ? `(select coalesce(max(event_position), 0) + 1 from public.media where event_id = ${lit(event.id)})` : 'null'}) returning id`);
  if (!event) loose.push(id);
  return { id, url: `${url}.${ext}` };
}
const flyersOf = (event) => rows(`select id, flyer_position from public.media where event_id = ${lit(event.id)} and flyer_position is not null order by flyer_position`);
const setPlace = (id, n) => run(`update public.media set flyer_position = ${n} where id = ${lit(id)};`);
const breaks = (fn, constraint) => assert.throws(fn, (err) => String(err.stderr).includes(`"${constraint}"`), constraint);

test('0018: the place is 1 to 3, for a ready photo on an event, one item per place', { skip }, () => {
  const e = makeEvent();
  const other = makeEvent();
  const a = makeItem(e);
  const b = makeItem(e);
  breaks(() => setPlace(a.id, 0), 'media_flyer_position_check');
  breaks(() => setPlace(a.id, 4), 'media_flyer_position_check');
  breaks(() => setPlace(makeItem(e, { kind: 'video' }).id, 1), 'media_flyer_photo_check');
  breaks(() => setPlace(makeItem(null).id, 1), 'media_flyer_event_check');
  breaks(() => setPlace(makeItem(e, { status: 'uploading' }).id, 1), 'media_flyer_ready_check');
  setPlace(a.id, 1);
  breaks(() => setPlace(b.id, 1), 'media_flyer_position_key');
  // the same place on another event is its own, and two flyers can change places in one transaction
  setPlace(makeItem(other).id, 1);
  setPlace(b.id, 2);
  run(`begin; update public.media set flyer_position = 2 where id = ${lit(a.id)}; update public.media set flyer_position = 1 where id = ${lit(b.id)}; commit;`);
  assert.deepEqual(flyersOf(e), [[b.id, '1'], [a.id, '2']]);
});

test('admin_media_flyers: up to three photos of that event, in order; the rest stop being flyers and stay on the event', { skip }, async () => {
  const { staff } = actors();
  const e = makeEvent();
  const [a, b, c, d] = [makeItem(e), makeItem(e), makeItem(e), makeItem(e)];
  const set = (ids) => store.mediaFlyers(staff, { event: e.slug, ids });
  let r = await set([a.id, b.id, c.id]);
  assert.deepEqual([r.changed, r.list, r.ids], [true, 'flyers', [a.id, b.id, c.id]]);
  assert.deepEqual(flyersOf(e), [[a.id, '1'], [b.id, '2'], [c.id, '3']]);
  assert.equal((await set([a.id, b.id, c.id])).changed, false);
  r = await set([c.id, a.id]);
  assert.deepEqual(flyersOf(e), [[c.id, '1'], [a.id, '2']]);
  assert.equal(value(`select count(*) from public.media where event_id = ${lit(e.id)} and event_position is not null`), '4', 'b is still a photo on the event');
  // the portal's item carries the place
  const item = (await store.media(e.slug)).items.find((x) => x.id === a.id);
  assert.equal(item.flyer_position, 2);
  assert.equal(await refusal(set([a.id, b.id, c.id, d.id])), 'invalid_media', 'three at most');
  assert.equal(await refusal(set([a.id, a.id])), 'invalid_media', 'each once');
  assert.deepEqual(flyersOf(e), [[c.id, '1'], [a.id, '2']], 'a refusal changes nothing');
  assert.equal((await set([])).changed, true);
  assert.deepEqual(flyersOf(e), []);
  // audited with counts and codes only
  const audit = rows(`select staff_id, target_type, target_id, details from public.audit_log
                       where action = 'media_placed' and target_id = ${lit(e.id)} order by created_at desc limit 1`)[0];
  assert.deepEqual(audit.slice(0, 3), [staff, 'event', e.id]);
  assert.deepEqual(JSON.parse(audit[3]), { list: 'flyers', event: e.slug, count: 0, was: 2 });
});

test('admin_media_flyers refuses: a video, a photo on another event or on none, one still uploading, an unknown one, no such event', { skip }, async () => {
  const { staff } = actors();
  const e = makeEvent();
  const ok = makeItem(e);
  const set = (ids, slug = e.slug) => refusal(store.mediaFlyers(staff, { event: slug, ids }));
  assert.equal(await set([ok.id, makeItem(e, { kind: 'video' }).id]), 'photos_only');
  assert.equal(await set([makeItem(makeEvent()).id]), 'event_only');
  assert.equal(await set([makeItem(null).id]), 'event_only');
  assert.equal(await set([makeItem(e, { status: 'uploading' }).id]), 'not_ready');
  assert.equal(await set(['11111111-1111-4111-8111-111111111111']), 'media_not_found');
  assert.equal(await set([], 'dbt-none'), 'event_not_found');
  assert.equal(await refusal(store.mediaFlyers('11111111-1111-4111-8111-111111111111', { event: e.slug, ids: [ok.id] })), 'not_on_team');
  assert.deepEqual(flyersOf(e), []);
});

test('a flyer moved to another event stops being one; any other change keeps its place, hidden or shown', { skip }, async () => {
  const { staff } = actors();
  const e = makeEvent();
  const to = makeEvent();
  const f = makeItem(e);
  await store.mediaFlyers(staff, { event: e.slug, ids: [f.id] });
  assert.equal(await refusal(store.mediaUpdate(staff, f.id, { visible: true })), 'alt_required', 'nothing shows without alt text');
  await store.mediaUpdate(staff, f.id, { alt: 'Sunset run, December 19, 4 PM, $20', visible: true });
  let r = await store.mediaUpdate(staff, f.id, { visible: false });
  assert.equal(r.media.flyer_position, 1, 'a hidden flyer keeps its place');
  r = await store.mediaUpdate(staff, f.id, { event: to.slug });
  assert.deepEqual([r.media.event, r.media.flyer_position, r.media.event_position], [to.slug, null, 1]);
});

test('public_media(): a listed event\'s shown flyers in order with their download address; never in the gallery or the event\'s photos', { skip }, async () => {
  const { staff } = actors();
  const e = makeEvent();
  const draft = makeEvent({ status: 'draft' });
  const photo = makeItem(e, { alt: 'A runner', visible: true });
  const one = makeItem(e, { alt: 'Flyer one', visible: true });
  const two = makeItem(e, { alt: 'Flyer two', visible: true });
  const hidden = makeItem(e, { alt: 'Flyer three' });
  const unlisted = makeItem(draft, { alt: 'Not out yet', visible: true });
  await store.mediaFlyers(staff, { event: e.slug, ids: [two.id, hidden.id, one.id] });
  await store.mediaFlyers(staff, { event: draft.slug, ids: [unlisted.id] });
  const at = Number(value('select coalesce(max(gallery_position), 0) from public.media'));
  run(`update public.media set gallery_position = case id when ${lit(photo.id)} then ${at + 1} else ${at + 2} end where id in (${lit(photo.id)}, ${lit(one.id)});`);

  const raw = await readPublicMedia();
  assert.deepEqual(raw.flyers[e.slug].map((m) => m.id), [two.id, one.id], 'in order, the hidden one left out');
  assert.deepEqual(raw.flyers[e.slug].map((m) => m.download_url), [`${two.url}?download=1`, `${one.url}?download=1`]);
  assert.deepEqual(Object.keys(raw.flyers[e.slug][0]).sort(), [...Object.keys(raw.events[e.slug][0]), 'download_url'].sort(), 'an item\'s usual keys and the address');
  assert.equal(raw.flyers[draft.slug], undefined, 'a draft is not listed');
  assert.deepEqual(raw.events[e.slug].map((m) => m.id), [photo.id], 'not among the event\'s photos');
  const gallery = raw.gallery.map((m) => m.id);
  assert.ok(gallery.includes(photo.id) && !gallery.includes(one.id), 'the gallery leaves a flyer out');
  assert.deepEqual(publicMediaOf(raw).flyers[e.slug].map((m) => m.download_url), raw.flyers[e.slug].map((m) => m.download_url), 'as /api/media gives it');
  // no longer a flyer: back in both, where it was
  await store.mediaFlyers(staff, { event: e.slug, ids: [two.id] });
  const back = await readPublicMedia();
  assert.deepEqual(back.events[e.slug].map((m) => m.id), [photo.id, one.id]);
  assert.ok(back.gallery.some((m) => m.id === one.id));
  // a deleted flyer goes with its place
  await store.mediaDelete(actors().owner, two.id);
  assert.equal((await readPublicMedia()).flyers[e.slug], undefined);
});

test('admin_events_without_flyer: open events between the two days, both included, with no flyer shown', { skip }, async () => {
  const { staff } = actors();
  const on = (event_date, over = {}) => makeEvent({ event_date, ...over });
  const none = on('2031-03-01');
  const last = on('2031-03-31');
  const hidden = on('2031-03-10');
  const shown = on('2031-03-11');
  on('2031-03-12', { status: 'closed' });
  on('2031-03-13', { status: 'draft' });
  on('2031-02-28');
  on('2031-04-01');
  await store.mediaFlyers(staff, { event: hidden.slug, ids: [makeItem(hidden, { alt: 'Hidden' }).id] });
  await store.mediaFlyers(staff, { event: shown.slug, ids: [makeItem(shown, { alt: 'Shown', visible: true }).id] });
  makeItem(none, { alt: 'A photo that is no flyer', visible: true });
  const list = await store.eventsWithoutFlyer('2031-03-01', '2031-03-31');
  assert.deepEqual(list.map((x) => x.slug), [none.slug, hidden.slug, last.slug]);
  assert.deepEqual(list[0], { slug: none.slug, name: none.name, event_date: '2031-03-01' });
});

test('0018: its functions are the server\'s only, security invoker, with an empty search_path; media keeps RLS and no policy', { skip }, () => {
  const names = ['admin_events_without_flyer', 'admin_media_flyers', 'admin_media_item_json', 'admin_media_update', 'public_media'];
  const fns = rows(`select p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'),
                           has_function_privilege('service_role', p.oid, 'execute'), p.prosecdef, array_to_string(p.proconfig, ',')
                      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (${lit(`{${names.join(',')}}`)}::text[]) order by 1`);
  assert.deepEqual(fns.map((r) => r[0]), names, 'one of each: none was left beside a new one');
  for (const f of fns) assert.deepEqual(f.slice(1), ['f', 'f', 't', 'f', 'search_path=""'], f[0]);
  assert.equal(value(`select relrowsecurity from pg_class where oid = 'public.media'::regclass`), 't');
  assert.equal(value(`select count(*) from pg_policies where schemaname = 'public' and tablename = 'media'`), '0');
  for (const role of ['anon', 'authenticated']) {
    assert.equal(value(`select has_column_privilege('${role}', 'public.media', 'flyer_position', 'select, insert, update, references')`), 'f', role);
  }
});
