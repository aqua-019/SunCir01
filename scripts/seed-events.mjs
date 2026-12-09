// Upsert the events in public/data.js into the events table, matched by slug.
//
//   node scripts/seed-events.mjs            write to Supabase
//   node scripts/seed-events.mjs --dry-run  print the rows and write nothing
//
// Reads .env.local when the Supabase variables are not already set (run `vercel env pull .env.local` first).
// Re-running overwrites these events' columns with what public/data.js says.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ZONE = 'America/New_York';
const dryRun = process.argv.includes('--dry-run');

// public/data.js is a browser script that sets window.SC. Run it in an empty context and take what it sets.
function loadSiteData() {
  const window = {};
  vm.runInNewContext(readFileSync(ROOT + 'public/data.js', 'utf8'), { window }, { filename: 'public/data.js' });
  if (!window.SC || !Array.isArray(window.SC.events)) throw new Error('public/data.js did not set window.SC.events');
  return window.SC;
}

// "4:00 pm" -> "16:00:00". Anything else is an error, not a guess.
function toTime(text) {
  if (text == null || text === '') return null;
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(String(text).trim());
  if (!m) throw new Error(`Cannot read the time "${text}"`);
  let h = Number(m[1]) % 12;
  if (m[3].toLowerCase() === 'pm') h += 12;
  return `${String(h).padStart(2, '0')}:${m[2]}:00`;
}

// Whole US dollars in data.js -> integer cents.
function toCents(dollars) {
  if (dollars == null) return null;
  const n = Number(dollars);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Cannot read the price "${dollars}"`);
  return Math.round(n * 100);
}

function todayInNewYork() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function toRow(e, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.iso || '')) throw new Error(`Event ${e.id} has no date`);
  const hasFee = (e.fee?.Adult ?? 0) > 0 || (e.fee?.Youth ?? 0) > 0;
  // Same rule as isPaid() in public/ui.js: hosted wins, then paid with a fee above zero, else free.
  const kind = e.kind === 'hosted' ? 'hosted' : e.paid && hasFee ? 'paid' : 'free';
  return {
    slug: e.id,
    name: e.name,
    event_date: e.iso,
    checkin_time: toTime(e.checkin),
    start_time: toTime(e.start),
    sunset_time: toTime(e.sunset),
    venue: e.place || null,
    address: e.addr || null,
    city: e.city || null,
    kind,
    fee_adult_cents: toCents(e.fee?.Adult ?? 0),
    fee_youth_cents: toCents(e.fee?.Youth ?? 0),
    capacity: e.cap ?? null,
    host_fee_cents: e.host ? toCents(e.host.fee) : null,
    host_up_to: e.host ? e.host.upTo ?? null : null,
    status: e.iso < today ? 'past' : 'open',
  };
}

const today = todayInNewYork();
const rows = loadSiteData().events.map((e) => toRow(e, today));

if (dryRun) {
  console.log(JSON.stringify(rows, null, 2));
  console.log(`Dry run: ${rows.length} events read from public/data.js. Nothing was written.`);
  process.exit(0);
}

// Values already in the environment win over the file.
if (existsSync(ROOT + '.env.local')) process.loadEnvFile(ROOT + '.env.local');

const { db } = await import('../lib/db.js');
const { data, error } = await db().from('events').upsert(rows, { onConflict: 'slug' }).select('slug, event_date, kind, status');
if (error) {
  console.error(`Seeding failed: ${error.message || error.code || 'unknown error'}`);
  process.exit(1);
}
for (const r of data) console.log(`${r.slug.padEnd(8)} ${r.event_date}  ${r.kind.padEnd(6)} ${r.status}`);
console.log(`Upserted ${data.length} events.`);

