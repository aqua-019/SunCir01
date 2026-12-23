// Step 22 moved two more rules into public/shared/rules.js, from copies written in both the browser and the server:
// reading a Postgres timestamp (momentOf) and an event's limits (EVENT_LIMITS, EVENT_SLUG, EVENT_TIME,
// eventFieldProblem). Each test holds the code as it was before, word for word, and checks that the browser's files and
// the server's modules still give the same answers with the one copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as R from '../public/shared/rules.js';
import { pageWindow } from './site-window.js';
import { nyTime } from '../lib/admin/entrants.js';
import { versionState } from '../lib/forms.js';
import { readEventCreate, readEventUpdate, LIMITS, NEW_SLUG } from '../lib/admin/events.js';
import { CHALLENGE_IDS } from '../lib/challenges.js';
import { isPlainObject, cleanLine, length } from '../lib/fields.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// ---------------------------------------------------------------- reading a Postgres timestamp

// Before step 22: the browser's three copies and lib/forms.js cut the digits past the millisecond; nyTime did not.
const OLD = {
  parse: (iso) => Date.parse(String(iso).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00')),
  nyParse: (iso) => new Date(String(iso).replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')).getTime(),
};
const MOMENTS = [
  '2026-12-09 15:04:05.123456+00', '2026-12-09 15:04:05+00', '2026-12-09T15:04:05.123+00:00', '2026-12-09T15:04:05Z',
  '2030-01-10 17:04:00+00', '2030-01-10T17:00:00.000+00:00', '2026-12-31 23:59:59.999999-05', '2026-12-09 15:04:59.9995+00',
  '2026-03-08 06:59:59.5+00', '2026-11-01 05:30:00.25+05:30', '2026-12-09 15:04:05.1+00', '2026-12-09', 'not a time', '', null,
];

test('momentOf reads every moment as the browser\'s and the server\'s copies did', () => {
  for (const m of MOMENTS) {
    const was = OLD.parse(m);
    const now = R.momentOf(m);
    assert.ok(Number.isNaN(was) ? Number.isNaN(now) : was === now, `${m}: ${was} then, ${now} now`);
  }
});

test('the portal\'s when (dom.js) and the Editor\'s moments (editor-tools.js) answer as before', () => {
  const window = pageWindow();
  vm.runInNewContext(read('../public/admin/dom.js'), { window });
  const fmtWhen = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const oldWhen = (iso) => { if (!iso) return ''; const d = new Date(OLD.parse(iso)); return isNaN(d.getTime()) ? '' : fmtWhen.format(d); };
  for (const m of MOMENTS) assert.equal(window.SCDOM.when(m), oldWhen(m), String(m));

  const editor = pageWindow();
  vm.runInNewContext(read('../public/admin/editor-core.js'), editor);
  vm.runInNewContext(read('../public/admin/editor-tools.js'), editor);
  const oldSame = (a, b) => {
    if (a === b) return true;
    if (a == null || b == null) return false;
    const x = OLD.parse(a || ''), y = OLD.parse(b || '');
    return !Number.isNaN(x) && x === y;
  };
  // Its draft is "nothing new" (elsewhere answers null) exactly when the two moments are the same one.
  const C = editor.SCEDITCORE;
  const pub = { id: 'p5', number: 5, published_at: '2030-01-09T12:00:00Z', published_by: 'Morgan Tidewell' };
  const strings = MOMENTS.filter((m) => typeof m === 'string' && m);
  for (const a of strings) {
    for (const b of strings) {
      const known = { draftId: 'd1', draftAt: a, publishedId: 'p5' };
      const state = { draft: { id: 'd1', number: 7, updated_at: b, updated_by: 'Morgan Tidewell' }, published: pub, discarded: null };
      assert.equal(C.elsewhere(known, state, false, null, String) === null, oldSame(b, a), `${a} / ${b}`);
    }
  }
});

test('nyTime (the CSV export) and versionState (a form sent from a version gone live) answer as before', () => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const oldNy = (v) => {
    if (v == null || v === '') return '';
    const d = v instanceof Date ? v : new Date(OLD.nyParse(v));
    if (Number.isNaN(d.getTime())) return '';
    const p = Object.fromEntries(parts.formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
  };
  for (const m of [...MOMENTS, new Date('2026-12-09T15:04:05Z')]) assert.equal(nyTime(m), oldNy(m), String(m));

  const now = Date.parse('2026-12-13T09:00:00Z');
  for (const live_until of ['2026-12-13 08:00:00.123456+00', '2026-12-12 08:59:59.999999+00', '2026-12-12T09:00:00+00:00', 'never']) {
    const was = Date.parse(String(live_until).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00'));
    const r = versionState({ number: 3, doc: {}, live_until }, { now });
    assert.equal(r.ok === true, Number.isFinite(was) && now - was <= 24 * 3600 * 1000, live_until);
  }
});

// ---------------------------------------------------------------- an event's limits

// The server's readers before step 22, word for word (lib/admin/events.js), for the fields the shared rules now hold.
const OLD_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const none = (v) => v === undefined || v === null || v === '';
const fail = (code, message, field = null, status = 400) => ({ ok: false, error: { status, code, message, field } });
function readTime(v, field, what) {
  if (none(v)) return { ok: true, value: null };
  if (typeof v !== 'string' || !OLD_TIME.test(v)) return fail('invalid_event', `Give the ${what} time as hours and minutes, such as 16:00, or leave it empty.`, field);
  return { ok: true, value: v };
}
function readCents(v, field, what, max) {
  if (!Number.isInteger(v) || v < 0 || v > max) {
    return fail('invalid_event', `${what} is whole dollars and cents from $0 to $${(max / 100).toLocaleString('en-US')}.`, field);
  }
  return { ok: true, value: v };
}
const OLD_READERS = {
  checkin_time: (v) => readTime(v, 'checkin_time', 'check-in'),
  start_time: (v) => readTime(v, 'start_time', 'start'),
  sunset_time: (v) => readTime(v, 'sunset_time', 'sunset'),
  fee_adult_cents: (v) => readCents(v, 'fee_adult_cents', 'The adult fee', 100_000),
  fee_youth_cents: (v) => readCents(v, 'fee_youth_cents', 'The youth fee', 100_000),
  capacity(v) {
    if (none(v)) return { ok: true, value: null };
    if (!Number.isInteger(v) || v < 1 || v > 2000) return fail('invalid_event', 'Capacity is a number of people from 1 to 2000, or empty for no limit.', 'capacity');
    return { ok: true, value: v };
  },
  host_fee_cents(v) {
    if (none(v)) return { ok: true, value: null };
    return readCents(v, 'host_fee_cents', 'The host fee', 1_000_000);
  },
  host_up_to(v) {
    if (none(v)) return { ok: true, value: null };
    if (!Number.isInteger(v) || v < 1 || v > 2000) return fail('invalid_event', 'How many guests the host fee covers: 1 to 2000, or empty.', 'host_up_to');
    return { ok: true, value: v };
  },
  challenges(v) {
    if (!Array.isArray(v) || v.length < 1 || v.length > 4 || !v.every((c) => CHALLENGE_IDS.includes(c)) || new Set(v).size !== v.length) {
      return fail('invalid_event', 'Choose one to four challenges, each once.', 'challenges');
    }
    return { ok: true, value: [...v] };
  },
  schedule(v) {
    if (!Array.isArray(v) || v.length > 20) return fail('invalid_event', 'The schedule holds up to 20 lines.', 'schedule');
    const lines = [];
    for (let i = 0; i < v.length; i++) {
      const line = v[i];
      const at = `Schedule line ${i + 1}`;
      if (!isPlainObject(line) || Object.keys(line).some((k) => !['time', 'title', 'note'].includes(k))) return fail('invalid_event', `${at} could not be read.`, 'schedule');
      if (typeof line.time !== 'string' || !OLD_TIME.test(line.time)) return fail('invalid_event', `${at}: give a time such as 15:30.`, 'schedule');
      const title = cleanLine(line.title);
      if (!title) return fail('invalid_event', `${at}: give it a title.`, 'schedule');
      if (length(title) > 40) return fail('invalid_event', `${at}: titles can be up to 40 characters.`, 'schedule');
      let note = null;
      if (!none(line.note)) {
        note = cleanLine(line.note);
        if (note === null) return fail('invalid_event', `${at}: the note could not be read.`, 'schedule');
        if (length(note) > 80) return fail('invalid_event', `${at}: notes can be up to 80 characters.`, 'schedule');
        note ||= null;
      }
      lines.push({ time: line.time, title, note, n: i });
    }
    lines.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : a.n - b.n));
    return { ok: true, value: lines.map(({ time, title, note }) => ({ time, title, note })) };
  },
};

const line = (time, title = 'Warm-up', note) => (note === undefined ? { time, title } : { time, title, note });
const VALUES = {
  checkin_time: [null, '', '16:00', '23:59', '24:00', '7:30', '16:60', 1600, '16:00:00'],
  fee_adult_cents: [0, 1, 3000, 100_000, 100_001, 999_999_999, -1, 12.5, '3000', null, ''],
  host_fee_cents: [null, '', 0, 1_000_000, 1_000_001, 2.5, '100'],
  capacity: [null, '', 1, 2000, 2001, 0, -3, 1.5, '40', 99999],
  host_up_to: [null, 1, 2000, 2001, 0, '12'],
  challenges: [['run'], ['run', 'pushups', 'squats', 'plank'], [], ['run', 'run'], ['run', 'swim'], 'run', null,
    ['plank', 'run', 'squats', 'pushups', 'run']],
  schedule: [[], [line('15:30'), line('09:00', 'Check-in', 'At the pier')], Array.from({ length: 20 }, (_, i) => line(`1${i % 10}:00`)),
    Array.from({ length: 21 }, () => line('10:00')), [line('25:00')], [line('9:00')], [{ time: '10:00', title: 'x', extra: 1 }], [line('10:00', '')],
    [line('10:00', 'x'.repeat(41))], [line('10:00', 'Go', 'n'.repeat(81))], 'none', null],
};
VALUES.start_time = VALUES.checkin_time;
VALUES.sunset_time = VALUES.checkin_time;
VALUES.fee_youth_cents = VALUES.fee_adult_cents;

test('the server reads each limited field as it did, with the shared rules', () => {
  for (const [field, values] of Object.entries(VALUES)) {
    for (const v of values) {
      const body = { slug: 'jan16', updated_at: '2026-12-01 12:00:00.123456+00', [field]: v };
      const now = readEventUpdate(body);
      const was = OLD_READERS[field](v);
      assert.deepEqual(now.ok ? now.value.fields[field] : now.error, was.ok ? was.value : was.error, `${field} ${JSON.stringify(v)}`);
    }
  }
  assert.deepEqual({ ...LIMITS }, { nameMax: 60, placeMax: 80, feeMaxCents: 100_000, hostFeeMaxCents: 1_000_000, capacityMax: 2000, scheduleMax: 20, titleMax: 40, noteMax: 80 });
  for (const s of ['jan16', 'ab', 'a', '-ab', 'Jan16', 'a'.repeat(32), 'a'.repeat(33), 'dec-19-2030', 'a_b']) {
    assert.equal(NEW_SLUG.test(s), /^[a-z0-9][a-z0-9-]{1,31}$/.test(s), s);
  }
});

test('eventFieldProblem says, in the server\'s words, exactly what the server refuses an event\'s limits with', () => {
  for (const [field, values] of Object.entries(VALUES)) {
    if (field === 'schedule') continue; // its lines are read by each side; the count is checked below
    for (const v of values) {
      const r = readEventUpdate({ slug: 'jan16', updated_at: '2026-12-01 12:00:00+00', [field]: v });
      assert.equal(R.eventFieldProblem(field, v), r.ok ? null : r.error.message, `${field} ${JSON.stringify(v)}`);
    }
  }
  assert.equal(R.eventFieldProblem('schedule', Array.from({ length: 21 }, () => line('10:00'))), 'The schedule holds up to 20 lines.');
  assert.equal(R.eventFieldProblem('schedule', Array.from({ length: 20 }, () => line('10:00'))), null);
  assert.equal(R.eventFieldProblem('name', 'x'.repeat(500)), null, 'fields without a limit here are left to each side');
  // A new event: the first field over a limit, in the order the server reads them, is the one it names.
  const created = readEventCreate({ slug: 'jan16', name: 'Pier', event_date: '2030-01-16', kind: 'paid', fee_adult_cents: 200_000, fee_youth_cents: 0, capacity: 5000 });
  assert.deepEqual([created.error.field, created.error.message], ['fee_adult_cents', R.eventFieldProblem('fee_adult_cents', 200_000)]);
});

test('the portal checks those limits before it sends, with the server\'s words, and takes the slug and the running order\'s length from the shared copy', () => {
  const src = read('../public/admin/portal-details.js');
  assert.match(src, /var R = window\.SCRULES;/);
  assert.match(src, /var SCHEDULE_MAX = R\.EVENT_LIMITS\.scheduleMax;/);
  assert.match(src, /R\.EVENT_SLUG\.test\(slug\)/);
  assert.match(src, /R\.eventFieldProblem\(/);
  // An update: checked after "Nothing changed." and before A.updateEvent, named as the server's refusal is.
  const save = src.slice(src.indexOf('function saveDetails()'), src.indexOf('function deleteDraft('));
  assert.ok(save.indexOf('overLimit(c.changed, keys)') > save.indexOf("note('Nothing changed.')"));
  assert.ok(save.indexOf('overLimit(c.changed, keys)') < save.indexOf('A.updateEvent('));
  assert.match(save, /mine\.dmsg = 'Not saved\. ' \+ over\.error;/);
  assert.match(save, /mine\.dmsg = P\.unsaved\(res, /, 'the server\'s refusal is said by the portal\'s one place for it (step 47)');
  assert.match(read('../public/admin/portal.js'), /function unsaved\(res, lost\) \{[^}]*: 'Not saved\. ' \+ \(A\.errorOf\(res\)\.message/, 'and reads the same way');
  // A new draft: checked before A.createEvent, shown as the server's message is.
  const create = src.slice(src.indexOf('function createDraft()'));
  assert.ok(create.indexOf('overLimit(f, EVENT_FORM_FIELDS)') > 0 && create.indexOf('overLimit(f, EVENT_FORM_FIELDS)') < create.indexOf('A.createEvent('));
  // The live notes under the form (detailNotes) are unchanged: detailChanges does not check the limits.
  const changes = src.slice(src.indexOf('function detailChanges()'), src.indexOf('function dfield('));
  assert.doesNotMatch(changes, /overLimit|eventFieldProblem/);
});
