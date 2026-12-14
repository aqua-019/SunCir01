// Load the photos and the reel in public/data.js into the media table, once.
//
//   node scripts/seed-media.mjs            write to Supabase
//   node scripts/seed-media.mjs --dry-run  say what it would change and write nothing
//   node scripts/seed-media.mjs --sql      print the same change as one SQL transaction and write nothing
//   node scripts/seed-media.mjs --thumbs   (step 17) point each seeded photo whose thumbnail is still the photo
//                                          itself at its 640 px copy in public/media/thumbs; with --dry-run or --sql
//                                          as above. Nothing else about any item changes, and a second run changes
//                                          nothing. Run it once the deployment that serves public/media/thumbs is live.
//
// The 15 photos and the reel are added if the table has no item with their file, ready and shown. Their files stay in
// public/media and the site serves them at /media/... (storage 'site'): nothing goes to Vercel Blob, and deleting one
// in the portal removes only its row. A photo's thumbnail is its 640 px copy in public/media/thumbs. Alt text, caption, date label, focus,
// width and height come from data.js, with the credit "from the current Sunset Circuit gallery"; the reel keeps the
// title and note the page shows under it today. Feb 22's four photos and Sep 12's plank photo go on those events, the
// reel on Sep 12 (first, as the board shows it today) and in the reel slot. The home strip is c31, sep12-plank, c34
// and s7-winners, and the gallery is SC.gallery in its order. No drone video.
//
// A new item takes its places only where they are free: the end of its event's order and of the gallery, the home
// strip only while it is empty, the reel slot only while no video holds it. Nothing that exists is changed, so a
// second run changes nothing. Run node scripts/seed-results.mjs first: the photos go on its past events.
//
// Reads .env.local when the Supabase variables are not already set (run `vercel env pull .env.local` first). --sql
// needs neither: paste its output into the Supabase SQL editor instead of running the script. Prints keys and counts,
// never a caption or alt text.

import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadSiteData, planMedia, mediaSql, mediaFilesOf, mediaItemsOf, thumbsPlan, thumbsSql } from '../lib/seed.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const thumbs = args.includes('--thumbs');
const rest = args.filter((a) => a !== '--thumbs');
const bad = rest.find((a) => a !== '--dry-run' && a !== '--sql');
if (bad || rest.length > 1 || args.length - rest.length > 1) {
  console.error(bad ? `Unknown argument: ${bad}` : 'Pick one of --dry-run and --sql.');
  console.error('Usage: node scripts/seed-media.mjs [--thumbs] [--dry-run | --sql]');
  process.exit(2);
}
const dryRun = args.includes('--dry-run');

const SC = loadSiteData(ROOT + 'public/data.js');
const sizes = Object.fromEntries(mediaFilesOf(SC).map((name) => [name, statSync(ROOT + 'public/media/' + name).size]));

if (args.includes('--sql')) {
  process.stdout.write(thumbs ? thumbsSql(SC, sizes) : mediaSql(SC, sizes));
  process.exit(0);
}

// Values already in the environment win over the file.
if (existsSync(ROOT + '.env.local')) process.loadEnvFile(ROOT + '.env.local');

const { db } = await import('../lib/db.js');
const fail = (error) => {
  console.error(`Seeding failed: ${error.code || 'unknown error'}`);
  process.exit(1);
};
const line = (key, text) => console.log(`${key.padEnd(16)} ${text}`);

// --thumbs: the seed's photo files in the table, and which still use the photo itself as their thumbnail
if (thumbs) {
  const files = mediaItemsOf(SC, sizes).filter((i) => i.row.kind === 'photo').map((i) => i.row.file_pathname);
  const got = await db().from('media').select('id, storage, file_pathname, file_url, thumb_url').in('file_pathname', files);
  if (got.error) fail(got.error);
  const plan = thumbsPlan(SC, sizes, got.data);
  if (dryRun) {
    for (const c of plan.change) line(c.key, `would use ${c.row.thumb_pathname}`);
    console.log(`Dry run: ${plan.change.length} photos to point at their thumbnails; ${plan.kept} left alone. Nothing was written.`);
    process.exit(0);
  }
  let done = 0;
  for (const c of plan.change) {
    // only while the row is still as the seed made it
    const { data, error } = await db().from('media').update(c.row).eq('id', c.id).eq('storage', 'site').eq('thumb_url', got.data.find((r) => r.id === c.id).file_url).select('id');
    if (error) fail(error);
    if (data.length) { done++; line(c.key, `now uses ${c.row.thumb_pathname}`); }
  }
  console.log(`Pointed ${done} photos at their thumbnails; ${plan.kept + plan.change.length - done} left alone.`);
  process.exit(0);
}

// What the database holds now
const items = mediaItemsOf(SC, sizes);
const slugs = [...new Set(items.map((i) => i.slug).filter(Boolean))];
const evs = await db().from('events').select('id, slug').in('slug', slugs);
if (evs.error) fail(evs.error);
const state = { pathnames: new Set(), events: new Map(), gallery_max: 0, home_taken: false, features: new Set() };
for (const e of evs.data) {
  const { data, error } = await db().from('media').select('event_position').eq('event_id', e.id).order('event_position', { ascending: false, nullsFirst: false }).limit(1);
  if (error) fail(error);
  state.events.set(e.slug, { id: e.id, max_position: data[0]?.event_position || 0 });
}
const have = await db().from('media').select('file_pathname').in('file_pathname', items.map((i) => i.row.file_pathname));
if (have.error) fail(have.error);
for (const m of have.data) state.pathnames.add(m.file_pathname);
const top = await db().from('media').select('gallery_position').not('gallery_position', 'is', null).order('gallery_position', { ascending: false }).limit(1);
if (top.error) fail(top.error);
state.gallery_max = top.data[0]?.gallery_position || 0;
const home = await db().from('media').select('id', { count: 'exact', head: true }).not('home_position', 'is', null);
if (home.error) fail(home.error);
state.home_taken = (home.count || 0) > 0;
const feats = await db().from('media').select('feature').not('feature', 'is', null);
if (feats.error) fail(feats.error);
for (const f of feats.data) state.features.add(f.feature);

const plan = planMedia(SC, sizes, state);
if (plan.missing.length) {
  console.error(`Run node scripts/seed-results.mjs first: ${plan.missing.join(', ')} ${plan.missing.length > 1 ? 'are' : 'is'} missing.`);
  process.exit(1);
}
const where = (a) => [a.slug ? `on ${a.slug} #${a.row.event_position}` : null, a.row.gallery_position ? `gallery #${a.row.gallery_position}` : null,
  a.row.home_position ? `home #${a.row.home_position}` : null, a.row.feature ? `the ${a.row.feature}` : null].filter(Boolean).join(', ') || 'no places';

if (dryRun) {
  for (const a of plan.add) line(a.key, `would be added, shown: ${where(a)}`);
  const kept = items.length - plan.add.length;
  if (kept) console.log(`Already in the table, left alone: ${kept}.`);
  console.log(`Dry run: ${plan.add.length} items to add. Nothing was written.`);
  process.exit(0);
}

if (plan.add.length) {
  // one insert: all of them or none
  const now = new Date().toISOString();
  const { error } = await db().from('media').insert(plan.add.map((a) => ({ ...a.row, first_shown_at: now })));
  if (error) fail(error);
  for (const a of plan.add) line(a.key, `added, shown: ${where(a)}`);
}
console.log(`Added ${plan.add.length} items; ${items.length - plan.add.length} were already there.`);
