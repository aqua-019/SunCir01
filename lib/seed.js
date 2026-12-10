// The seed scripts' shared parts (scripts/seed-events.mjs and scripts/seed-results.mjs): reading public/data.js, the
// rows each script writes, what a run would change given what the database already holds, and the one transaction
// that --sql prints. Pure apart from loadSiteData(), which reads the file.
//
// The plan functions and the SQL follow the same rules, so running the script and pasting its --sql output end in the
// same rows, and a second run of either changes nothing:
//
//   seed-events    adds the events in data.js that the table does not have (as draft, or past if the date has gone)
//                  and fills an existing event's empty running order from data.js. Nothing else changes, unless
//                  --overwrite: then every data.js column of an existing event is written again, except its status
//                  and its running order (both belong to the portal).
//   seed-results   adds the past events in data.js that the table does not have, then, for each of them that has no
//                  results yet, its results, published. An event that already has results is left alone. Then each
//                  record the table does not have. A record is never replaced.

import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { CHALLENGE_IDS, UNCLAIMED, parseValue } from './challenges.js';

export const ZONE = 'America/New_York';
// Where the past circuits in data.js were held.
export const PAST_CITY = 'Jacksonville Beach, FL';
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

// public/data.js is a browser script that sets window.SC. Run it in an empty context and take what it sets.
export function loadSiteData(file) {
  const window = {};
  vm.runInNewContext(readFileSync(file, 'utf8'), { window }, { filename: 'public/data.js' });
  if (!window.SC || !Array.isArray(window.SC.events)) throw new Error('public/data.js did not set window.SC.events');
  // plain data, made in this realm: what the vm made has its own Array and Object
  return JSON.parse(JSON.stringify(window.SC));
}

export function todayInNewYork(at = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

// "4:00 pm" -> "16:00:00". Anything else is an error, not a guess.
export function toTime(text) {
  if (text == null || text === '') return null;
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(String(text).trim());
  if (!m) throw new Error(`Cannot read the time "${text}"`);
  let h = Number(m[1]) % 12;
  if (m[3].toLowerCase() === 'pm') h += 12;
  return `${String(h).padStart(2, '0')}:${m[2]}:00`;
}

// Whole US dollars in data.js -> integer cents.
export function toCents(dollars) {
  if (dollars == null) return null;
  const n = Number(dollars);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Cannot read the price "${dollars}"`);
  return Math.round(n * 100);
}

// "Oct 14, 2026" -> "2026-10-14".
export function isoOfLabel(label) {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(String(label || '').trim());
  const month = m ? MONTHS.indexOf(m[1]) : -1;
  if (month < 0) throw new Error(`Cannot read the date "${label}"`);
  return `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

// The sample running order in data.js is an evening at the beach and its times carry no am or pm: "3:30" is
// 15:30. 12:xx stays 12:xx.
export function scheduleTime(text) {
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(String(text || '').trim());
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) throw new Error(`Cannot read the schedule time "${text}"`);
  const h = Number(m[1]) === 12 ? 12 : Number(m[1]) + 12;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

// An event in data.js as an events row: the columns seed-events writes. Never status or schedule.
export function eventRowOf(e) {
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
  };
}
export const EVENT_COLUMNS = Object.freeze(Object.keys(eventRowOf({ id: 'x', name: 'x', iso: '2000-01-01' })));

// The running order data.js holds for an event: SC.schedule belongs to SC.scheduleEvent (Dec 19). [] for any other.
export function scheduleLinesOf(SC, slug) {
  if (!Array.isArray(SC.schedule) || slug !== SC.scheduleEvent) return [];
  return SC.schedule.map(([time, title, note]) => ({ time: scheduleTime(time), title, note: note || null }));
}

// A new event's status: a draft, or past if its date has gone.
export function newStatus(row, today) {
  return row.event_date < today ? 'past' : 'draft';
}

// What seed-events would change. existing: Map slug -> { schedule } for the events the table holds.
// Answers { add: [rows with status and schedule], update: [rows, --overwrite only], fill: [{ slug, schedule }] }.
export function planEvents(SC, existing, { overwrite = false, today }) {
  const add = [];
  const update = [];
  const fill = [];
  for (const row of SC.events.map(eventRowOf)) {
    const schedule = scheduleLinesOf(SC, row.slug);
    const have = existing.get(row.slug);
    if (!have) {
      add.push({ ...row, status: newStatus(row, today), schedule });
      continue;
    }
    if (overwrite) update.push(row);
    if (schedule.length && (!Array.isArray(have.schedule) || have.schedule.length === 0)) fill.push({ slug: row.slug, schedule });
  }
  return { add, update, fill };
}

// ---------------------------------------------------------------- results

// A result's value in data.js (55, or "1:18") as the whole number the table holds.
export function valueOf(challenge, v) {
  const p = parseValue(challenge, typeof v === 'number' ? String(v) : v);
  if (!p.ok) throw new Error(`Cannot read the ${challenge} value "${v}"`);
  return p.value;
}

// The past events in data.js as events rows: past, free, in Jacksonville Beach, with their challenges in the order
// they were run (the board's tabs).
export function pastEventRowsOf(SC) {
  return Object.keys(SC.past).map((slug) => {
    const p = SC.past[slug];
    const challenges = p.order.filter((c, i) => CHALLENGE_IDS.includes(c) && p.order.indexOf(c) === i);
    if (!challenges.length) throw new Error(`Past event ${slug} has no challenges`);
    return {
      slug,
      name: p.title,
      event_date: isoOfLabel(p.label),
      city: PAST_CITY,
      kind: 'free',
      fee_adult_cents: 0,
      fee_youth_cents: 0,
      status: 'past',
      challenges,
    };
  });
}

// One past event's results: { challenge, name, value }, name null for "Unknown Athlete" (unclaimed).
export function resultRowsOf(SC, slug) {
  const p = SC.past[slug];
  const out = [];
  for (const c of p.order) {
    for (const row of p.r[c] || []) {
      const unclaimed = row[2] === 'unknown' || row[0] === UNCLAIMED;
      out.push({ challenge: c, name: unclaimed ? null : String(row[0]).trim(), value: valueOf(c, row[1]) });
    }
  }
  return out;
}

// The records in data.js: { challenge, name, value, record_date, event }, event the slug of the past event on that
// date, or null when the record comes from no event in data.js.
export function recordRowsOf(SC) {
  const byDate = new Map(pastEventRowsOf(SC).map((e) => [e.event_date, e.slug]));
  return SC.records.map((r) => {
    const record_date = isoOfLabel(r.when);
    return { challenge: r.c, name: String(r.who).trim(), value: valueOf(r.c, r.v), record_date, event: byDate.get(record_date) || null };
  });
}

// The result a record was made from: the one on its event, in its challenge, with its name and value.
export function sourceResultOf(record, results) {
  if (!record.event) return null;
  const name = record.name.toLowerCase();
  return results.find((r) => r.challenge === record.challenge && r.name != null && r.name.toLowerCase() === name && r.value === record.value) || null;
}

// What seed-results would change. state: { events: Map slug -> { challenges, results: <count> }, records: Set of
// challenges }. Answers { events: [rows to add], results: [{ slug, rows }] (each also published), records: [rows] }.
export function planResults(SC, state) {
  const events = [];
  const results = [];
  for (const ev of pastEventRowsOf(SC)) {
    const have = state.events.get(ev.slug);
    if (!have) events.push(ev);
    if (have && have.results > 0) continue;
    const held = have ? have.challenges || [] : ev.challenges;
    const rows = resultRowsOf(SC, ev.slug).filter((r) => held.includes(r.challenge));
    if (rows.length) results.push({ slug: ev.slug, rows });
  }
  const records = recordRowsOf(SC).filter((r) => !state.records.has(r.challenge));
  return { events, results, records };
}

// ---------------------------------------------------------------- SQL for --sql

export function sqlValue(v) {
  if (v == null) return 'null';
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) throw new Error(`Not a whole number: ${v}`);
    return String(v);
  }
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  // a list of words (challenges) is text[]; anything else that is not a scalar (a running order) is jsonb
  if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string')) return `array[${v.map(sqlValue).join(', ')}]::text[]`;
  if (typeof v === 'object') return `${sqlText(JSON.stringify(v))}::jsonb`;
  return sqlText(v);
}
function sqlText(s) {
  const t = String(s);
  // control characters never belong in these rows; refuse rather than print something odd
  if (/[\u0000-\u001f\u007f]/.test(t)) throw new Error('A value holds a control character');
  return `'${t.replace(/'/g, "''")}'`;
}
const typed = (col, v) =>
  v == null && col.endsWith('_time') ? 'null::time'
    : v == null && (col.endsWith('_cents') || col === 'capacity' || col === 'host_up_to') ? 'null::integer'
      : v == null ? 'null::text'
        : col === 'event_date' || col === 'record_date' ? `date ${sqlText(v)}`
          : col.endsWith('_time') ? `time ${sqlText(v)}`
            : sqlValue(v);

const HEADER = (script, what) => [
  `-- Generated by node scripts/${script} --sql${what ? ' ' + what : ''}.`,
  '-- One transaction. Paste it into the Supabase SQL editor for "Sunset Circuit Supabase", or run it with psql.',
  '-- Safe to run again: a second run changes nothing.',
];
const NY_TODAY = "(now() at time zone 'America/New_York')::date";

export function eventsSql(SC, { overwrite = false } = {}) {
  const rows = SC.events.map(eventRowOf);
  const cols = [...EVENT_COLUMNS, 'status', 'schedule'];
  const values = rows.map((r) => {
    const status = `case when date ${sqlText(r.event_date)} < ${NY_TODAY} then 'past' else 'draft' end`;
    return `  (${EVENT_COLUMNS.map((c) => typed(c, r[c])).join(', ')}, ${status}, ${sqlValue(scheduleLinesOf(SC, r.slug))})`;
  });
  const out = [...HEADER('seed-events.mjs', overwrite ? '--overwrite' : ''), '', 'begin;', ''];
  out.push(overwrite
    ? '-- Every event in public/data.js. One that exists gets its data.js columns again; its status and its running order stay.'
    : '-- The events in public/data.js that the table does not have: a draft, or past if the date has gone.');
  out.push(`insert into public.events (${cols.join(', ')})`, 'values', values.join(',\n'));
  out.push(overwrite
    ? `on conflict (slug) do update set ${EVENT_COLUMNS.filter((c) => c !== 'slug').map((c) => `${c} = excluded.${c}`).join(', ')};`
    : 'on conflict (slug) do nothing;');
  for (const r of rows) {
    const lines = scheduleLinesOf(SC, r.slug);
    if (!lines.length) continue;
    out.push('', `-- ${r.slug}: the running order in public/data.js, only if the event has none.`,
      `update public.events set schedule = ${sqlValue(lines)} where slug = ${sqlText(r.slug)} and schedule = '[]'::jsonb;`);
  }
  out.push('', 'commit;');
  return out.join('\n') + '\n';
}

export function resultsSql(SC) {
  const events = pastEventRowsOf(SC);
  const cols = ['slug', 'name', 'event_date', 'city', 'kind', 'fee_adult_cents', 'fee_youth_cents', 'status', 'challenges'];
  const out = [...HEADER('seed-results.mjs'), '', 'begin;', ''];
  out.push('-- The past events in public/data.js that the table does not have.');
  out.push(`insert into public.events (${cols.join(', ')})`, 'values',
    events.map((e) => `  (${cols.map((c) => typed(c, e[c])).join(', ')})`).join(',\n'), 'on conflict (slug) do nothing;');
  for (const e of events) {
    const rows = resultRowsOf(SC, e.slug);
    out.push('', `-- ${e.slug}: its results, published, only if it has none yet. Unclaimed results have no name.`,
      'with ev as (',
      '  select e.id, e.challenges from public.events as e',
      `   where e.slug = ${sqlText(e.slug)} and not exists (select 1 from public.results as r where r.event_id = e.id)`,
      '), added as (',
      '  insert into public.results (event_id, challenge, name, value)',
      '  select ev.id, v.challenge, v.name, v.value',
      '    from ev cross join (values',
      rows.map((r) => `      (${sqlText(r.challenge)}, ${r.name == null ? 'null::text' : sqlText(r.name)}, ${sqlValue(r.value)})`).join(',\n'),
      '    ) as v (challenge, name, value)',
      '   where v.challenge = any(ev.challenges)',
      '  returning event_id',
      ')',
      'update public.events set results_published_at = now()',
      ' where id in (select event_id from added) and results_published_at is null;');
  }
  const recs = recordRowsOf(SC);
  out.push('', '-- The records the table does not have. A record that exists is never replaced.',
    'insert into public.records (challenge, name, value, record_date, event_id, result_id)',
    'select v.challenge, v.name, v.value, v.record_date, e.id,',
    '       (select r.id from public.results as r',
    '         where r.event_id = e.id and r.challenge = v.challenge and lower(r.name) = lower(v.name) and r.value = v.value',
    '         order by r.entered_at, r.id limit 1)',
    '  from (values',
    recs.map((r) => `    (${sqlText(r.challenge)}, ${sqlText(r.name)}, ${sqlValue(r.value)}, date ${sqlText(r.record_date)}, ${r.event ? sqlText(r.event) : 'null::text'})`).join(',\n'),
    '  ) as v (challenge, name, value, record_date, slug)',
    '  left join public.events as e on e.slug = v.slug',
    'on conflict (challenge) do nothing;',
    '', 'commit;');
  return out.join('\n') + '\n';
}
