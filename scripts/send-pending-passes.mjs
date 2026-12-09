// Send the pass email to every registration that has none recorded as sent.
//
//   node scripts/send-pending-passes.mjs                  every listed event that has not taken place yet
//   node scripts/send-pending-passes.mjs --event dec19    one event
//   node scripts/send-pending-passes.mjs --dry-run        count them and send nothing
//
// It exists for sign-ups made before RESEND_API_KEY was set. Run it once after turning email on.
// Reads .env.local when the variables are not already set. It needs SUPABASE_URL, SUPABASE_SECRET_KEY,
// RESEND_API_KEY and EMAIL_FROM (EMAIL_REPLY_TO too, if it is used): pull the production values with
//   vercel env pull .env.local --environment=production
//
// Prints counts only, never an address or a name. Sends one email at a time, at most four a second, well under
// Resend's 10 requests a second. Stops at the first daily_quota_exceeded (or monthly_quota_exceeded): run it again
// after midnight UTC to send the rest. A reserved test address is recorded as skipped and stays pending.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PACE_MS = 250;
const STOP_ON = ['daily_quota_exceeded', 'monthly_quota_exceeded'];

function usage(message) {
  if (message) console.error(message);
  console.error('Usage: node scripts/send-pending-passes.mjs [--event <slug>] [--dry-run]');
  process.exit(2);
}

const args = process.argv.slice(2);
let dryRun = false;
let slug = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--dry-run') dryRun = true;
  else if (args[i] === '--event') {
    slug = args[++i];
    if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) usage('--event needs an event slug, such as dec19.');
  } else usage(`Unknown argument: ${args[i]}`);
}

// Values already in the environment win over the file.
if (existsSync(ROOT + '.env.local')) process.loadEnvFile(ROOT + '.env.local');

const { db } = await import('../lib/db.js');
const { emailConfig } = await import('../lib/email.js');
const { sendPassEmail } = await import('../lib/notify.js');

const fail = (what, err) => {
  console.error(`${what}: ${err?.code || err?.name || 'error'}`);
  process.exit(1);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tally = (map, key) => map.set(key, (map.get(key) || 0) + 1);
const list = (map) => [...map].map(([k, n]) => `${k} ${n}`).join(', ');

let pending;
try {
  const { data, error } = await db().rpc('registrations_without_pass_email', { p_event_slug: slug });
  if (error) throw error;
  pending = data || [];
} catch (err) {
  fail('Could not read the registrations', err);
}

const byEvent = new Map();
for (const p of pending) tally(byEvent, p.event_slug);
const scope = slug ? `event ${slug}` : 'listed events that have not taken place yet';
console.log(`${pending.length} registration${pending.length === 1 ? '' : 's'} on ${scope} with no pass email sent` +
  (byEvent.size ? ` (${list(byEvent)}).` : '.'));

const config = emailConfig();
if (dryRun) {
  console.log(`Dry run: nothing was sent. Email is ${config.configured ? 'on' : 'off'}.`);
  process.exit(0);
}
if (!pending.length) process.exit(0);
if (!config.configured) {
  console.error('Email is off: set RESEND_API_KEY and EMAIL_FROM first. Nothing was sent.');
  process.exit(1);
}

// sendEmail logs a code per email; the totals below say the same thing once.
const quiet = { info() {}, warn() {}, error: console.error };
const counts = new Map();
const reasons = new Map();
let stopped = null;

for (const p of pending) {
  let details;
  try {
    const { data, error } = await db().rpc('pass_email_details', { p_registration_id: p.registration_id });
    if (error) throw error;
    details = data;
  } catch (err) {
    tally(counts, 'failed');
    tally(reasons, `unreadable ${err?.code || err?.name || 'error'}`);
    continue;
  }
  if (!details) continue;

  const r = await sendPassEmail(details, { config, log: quiet });
  tally(counts, r.status);
  if (r.status !== 'sent' && r.reason) tally(reasons, r.reason);
  if (STOP_ON.includes(r.reason)) {
    stopped = r.reason;
    break;
  }
  await sleep(PACE_MS);
}

const done = [...counts.values()].reduce((a, b) => a + b, 0);
console.log(`Tried ${done} of ${pending.length}: ${list(counts) || 'none'}.` + (reasons.size ? ` Reasons: ${list(reasons)}.` : ''));
if (stopped) {
  console.log(`Stopped at ${stopped}. ${pending.length - done} left: run this again once the quota resets (midnight UTC for the daily one).`);
  process.exit(1);
}
