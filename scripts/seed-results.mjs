// Load the past events, their results and the records in public/data.js into the database, once.
//
//   node scripts/seed-results.mjs            write to Supabase
//   node scripts/seed-results.mjs --dry-run  say what it would change and write nothing
//   node scripts/seed-results.mjs --sql      print the same change as one SQL transaction and write nothing
//
// The past events (oct14, sep12, apr5, feb22) are added if missing: past, free, in Jacksonville Beach, FL, with their
// challenges in the order they were run. Each of them that has no results yet gets its results, published, with
// "Unknown Athlete" saved as an unclaimed result (no name). An event that already has results is left alone, so
// nothing the team entered or corrected is touched. Then each of the four records is added if the table has none for
// that challenge, with the event it was set at when data.js has it. A record is never replaced. A second run changes
// nothing.
//
// Reads .env.local when the Supabase variables are not already set (run `vercel env pull .env.local` first). --sql
// needs neither: paste its output into the Supabase SQL editor instead of running the script. Prints slugs and
// counts, never an athlete's name.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadSiteData, planResults, resultsSql, pastEventRowsOf, sourceResultOf } from '../lib/seed.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const bad = args.find((a) => a !== '--dry-run' && a !== '--sql');
if (bad || args.length > 1) {
  console.error(bad ? `Unknown argument: ${bad}` : 'Pick one of --dry-run and --sql.');
  console.error('Usage: node scripts/seed-results.mjs [--dry-run | --sql]');
  process.exit(2);
}
const dryRun = args.includes('--dry-run');

const SC = loadSiteData(ROOT + 'public/data.js');

if (args.includes('--sql')) {
  process.stdout.write(resultsSql(SC));
  process.exit(0);
}

// Values already in the environment win over the file.
if (existsSync(ROOT + '.env.local')) process.loadEnvFile(ROOT + '.env.local');

const { db } = await import('../lib/db.js');
const fail = (error) => {
  console.error(`Seeding failed: ${error.message || error.code || 'unknown error'}`);
  process.exit(1);
};
const line = (slug, text) => console.log(`${slug.padEnd(8)} ${text}`);
const slugs = pastEventRowsOf(SC).map((e) => e.slug);

async function readEvents() {
  const { data, error } = await db().from('events').select('id, slug, challenges').in('slug', slugs);
  if (error) fail(error);
  return new Map(data.map((e) => [e.slug, e]));
}

// What the database holds now
const events = await readEvents();
const state = { events: new Map(), records: new Set() };
for (const [slug, e] of events) {
  const { count, error } = await db().from('results').select('id', { count: 'exact', head: true }).eq('event_id', e.id);
  if (error) fail(error);
  state.events.set(slug, { challenges: e.challenges, results: count || 0 });
}
const recs = await db().from('records').select('challenge');
if (recs.error) fail(recs.error);
for (const r of recs.data) state.records.add(r.challenge);

const plan = planResults(SC, state);

if (dryRun) {
  for (const e of plan.events) line(e.slug, 'would be added as past');
  for (const r of plan.results) line(r.slug, `would get ${r.rows.length} results, published`);
  for (const r of plan.records) line(r.challenge, `record would be added${r.event ? `, from ${r.event}` : ''}`);
  const skipped = slugs.filter((s) => state.events.get(s)?.results > 0);
  if (skipped.length) console.log(`Already have results, left alone: ${skipped.join(', ')}.`);
  console.log(`Dry run: ${plan.events.length} events, ${plan.results.length} events' results and ${plan.records.length} records to add. Nothing was written.`);
  process.exit(0);
}

if (plan.events.length) {
  // ignoreDuplicates: an event added meanwhile is left as it is
  const { data, error } = await db().from('events').upsert(plan.events, { onConflict: 'slug', ignoreDuplicates: true }).select('slug');
  if (error) fail(error);
  for (const r of data) line(r.slug, 'added as past');
}
const now = await readEvents();
const saved = new Map();
for (const { slug, rows } of plan.results) {
  const ev = now.get(slug);
  if (!ev) continue;
  const { data, error } = await db().from('results').insert(rows.map((r) => ({ event_id: ev.id, ...r }))).select('id, challenge, name, value');
  if (error) fail(error);
  saved.set(slug, data);
  const pub = await db().from('events').update({ results_published_at: new Date().toISOString() }).eq('id', ev.id).is('results_published_at', null);
  if (pub.error) fail(pub.error);
  line(slug, `${data.length} results added, published`);
}
for (const r of plan.records) {
  const ev = r.event ? now.get(r.event) : null;
  let from = null;
  if (ev) {
    let rows = saved.get(r.event);
    if (!rows) {
      const { data, error } = await db().from('results').select('id, challenge, name, value').eq('event_id', ev.id).eq('challenge', r.challenge);
      if (error) fail(error);
      rows = data;
    }
    from = sourceResultOf(r, rows);
  }
  const row = { challenge: r.challenge, name: r.name, value: r.value, record_date: r.record_date, event_id: ev ? ev.id : null, result_id: from ? from.id : null };
  const { data, error } = await db().from('records').upsert(row, { onConflict: 'challenge', ignoreDuplicates: true }).select('challenge');
  if (error) fail(error);
  if (data.length) line(r.challenge, `record added${ev ? `, from ${r.event}` : ''}`);
}
console.log(`Added ${plan.events.length} events, ${plan.results.length} events' results and ${plan.records.length} records.`);
