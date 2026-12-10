// Add the events in public/data.js that the events table does not have, matched by slug.
//
//   node scripts/seed-events.mjs              write to Supabase
//   node scripts/seed-events.mjs --dry-run    say what it would change and write nothing
//   node scripts/seed-events.mjs --sql        print the same change as one SQL transaction and write nothing
//   node scripts/seed-events.mjs --overwrite  also write every data.js column of the events that exist (step 1 to 7)
//
// From step 8 the owners add and edit events in the portal, so by default this only adds the events that are
// missing, and fills an existing event's empty running order from data.js (Dec 19's is SC.schedule). It changes
// nothing else, and a second run changes nothing. A new event starts as draft, or past if its date has gone, and is
// opened on purpose. An event's status and its running order are never overwritten, even with --overwrite.
//
// Reads .env.local when the Supabase variables are not already set (run `vercel env pull .env.local` first). --sql
// needs neither: paste its output into the Supabase SQL editor instead of running the script.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadSiteData, planEvents, eventsSql, todayInNewYork } from '../lib/seed.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const KNOWN = ['--dry-run', '--sql', '--overwrite'];
const bad = args.find((a) => !KNOWN.includes(a));
if (bad) {
  console.error(`Unknown argument: ${bad}`);
  console.error('Usage: node scripts/seed-events.mjs [--dry-run | --sql] [--overwrite]');
  process.exit(2);
}
const dryRun = args.includes('--dry-run');
const sqlOnly = args.includes('--sql');
const overwrite = args.includes('--overwrite');
if (dryRun && sqlOnly) {
  console.error('Pick one of --dry-run and --sql.');
  process.exit(2);
}

const SC = loadSiteData(ROOT + 'public/data.js');

if (sqlOnly) {
  process.stdout.write(eventsSql(SC, { overwrite }));
  process.exit(0);
}

// Values already in the environment win over the file.
if (existsSync(ROOT + '.env.local')) process.loadEnvFile(ROOT + '.env.local');

const { db } = await import('../lib/db.js');
const fail = (error) => {
  console.error(`Seeding failed: ${error.message || error.code || 'unknown error'}`);
  process.exit(1);
};

const slugs = SC.events.map((e) => e.id);
const found = await db().from('events').select('slug, schedule').in('slug', slugs);
if (found.error) fail(found.error);
const plan = planEvents(SC, new Map(found.data.map((r) => [r.slug, r])), { overwrite, today: todayInNewYork() });

const line = (slug, text) => console.log(`${slug.padEnd(8)} ${text}`);
if (dryRun) {
  for (const r of plan.add) line(r.slug, `would be added as ${r.status}${r.schedule.length ? `, with ${r.schedule.length} schedule lines` : ''}`);
  for (const r of plan.update) line(r.slug, 'would get its data.js columns again (status and running order kept)');
  for (const f of plan.fill) line(f.slug, `would get the ${f.schedule.length}-line running order from data.js`);
  console.log(`Dry run: ${plan.add.length} to add, ${plan.update.length} to overwrite, ${plan.fill.length} running orders to fill. Nothing was written.`);
  process.exit(0);
}

if (plan.add.length) {
  // ignoreDuplicates: an event added meanwhile is left as it is
  const { data, error } = await db().from('events').upsert(plan.add, { onConflict: 'slug', ignoreDuplicates: true }).select('slug, status');
  if (error) fail(error);
  for (const r of data) line(r.slug, `added as ${r.status}`);
}
if (plan.update.length) {
  // status and schedule are not in these rows, so the upsert leaves them as they are
  const { data, error } = await db().from('events').upsert(plan.update, { onConflict: 'slug' }).select('slug, status');
  if (error) fail(error);
  for (const r of data) line(r.slug, `data.js columns written again, status ${r.status} kept`);
}
for (const f of plan.fill) {
  const { data, error } = await db().from('events').update({ schedule: f.schedule }).eq('slug', f.slug).select('slug');
  if (error) fail(error);
  if (data.length) line(f.slug, `running order filled, ${f.schedule.length} lines`);
}
console.log(`Added ${plan.add.length}, overwrote ${plan.update.length} and filled ${plan.fill.length} running orders.`);
