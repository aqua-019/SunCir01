// Results: the portal's request readers and screen, and what GET /api/results answers the public page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readResultSave, readPublish, readRecordSet, readClaimId, resultsScreenOf, publicResultsOf, recordsOf } from '../lib/results.js';
import { handleResults } from '../api/results.js';
import { validateMessage } from '../lib/messages.js';
import { teamNotice } from '../lib/email-templates.js';

const RID = '0b8f6a2e-3c1d-4e5f-9a7b-1c2d3e4f5a6b';
const R1 = '11111111-2222-4333-8444-555555555555';
const err = (r) => (r.ok ? null : [r.error.code, r.error.field]);

test('results/save: an add needs a request_id, a change an id; the value is already a whole number', () => {
  const add = readResultSave({ event: 'dec19', challenge: 'run', name: ' Ben  S. ', value: 78, request_id: RID.toUpperCase() });
  assert.deepEqual(add.value, { event: 'dec19', challenge: 'run', id: null, name: 'Ben S.', value: 78, requestId: RID });
  assert.equal(readResultSave({ event: 'dec19', challenge: 'run', name: '', value: 78, request_id: RID }).value.name, null, 'empty is unclaimed');
  assert.deepEqual(err(readResultSave({ event: 'dec19', challenge: 'run', name: 'A', value: 78 })), ['invalid', 'request_id']);
  assert.equal(readResultSave({ event: 'dec19', challenge: 'run', id: R1, name: 'A', value: 78 }).ok, true, 'a change needs no request_id');
  assert.deepEqual(err(readResultSave({ event: 'dec19', challenge: 'run', id: 'x', name: 'A', value: 78 })), ['invalid', 'id']);
  assert.deepEqual(err(readResultSave({ event: 'Dec 19', challenge: 'run', name: 'A', value: 78, request_id: RID })), ['invalid', 'event']);
  assert.deepEqual(err(readResultSave({ event: 'dec19', challenge: 'run', name: 'A', value: '1:18', request_id: RID })), ['invalid_result', 'value']);
  assert.deepEqual(err(readResultSave({ event: 'dec19', challenge: 'plank', name: 'A', value: 3600, request_id: RID })), ['invalid_result', 'value']);
  assert.deepEqual(err(readResultSave({ event: 'dec19', challenge: 'squats', name: 'A', value: 1000, request_id: RID })), ['invalid_result', 'value']);
  assert.deepEqual(err(readResultSave({ event: 'dec19', challenge: 'run', name: 'n'.repeat(41), value: 78, request_id: RID })), ['invalid_result', 'name']);
});

test('publish, record and claim requests', () => {
  assert.deepEqual(readPublish({ event: 'dec19', published: true }).value, { event: 'dec19', published: true });
  assert.deepEqual(err(readPublish({ event: 'dec19', published: 'true' })), ['invalid', 'published']);
  assert.deepEqual(readRecordSet({ result_id: R1 }).value, { resultId: R1, byHand: false });
  assert.deepEqual(readRecordSet({ challenge: 'run', name: 'David H.', value: 66, date: '2025-11-09' }).value,
    { byHand: true, challenge: 'run', name: 'David H.', value: 66, date: '2025-11-09' });
  assert.deepEqual(err(readRecordSet({ challenge: 'run', name: 'David H.', value: 66, date: '2025-02-30' })), ['invalid_record', 'date']);
  assert.deepEqual(err(readRecordSet({ challenge: 'run', name: '', value: 66, date: '2025-11-09' })), ['invalid_record', 'name']);
  assert.deepEqual(err(readRecordSet({ challenge: 'run', name: 'D', value: 0, date: '2025-11-09' })), ['invalid_record', 'value']);
  assert.deepEqual(err(readRecordSet({ result_id: 'nope' })), ['invalid', 'result_id']);
  assert.deepEqual(readClaimId({ id: R1.toUpperCase() }).value, R1);
  assert.deepEqual(err(readClaimId({ id: 5 })), ['invalid', 'id']);
});

const SCREEN = {
  today: '2026-12-19',
  event: { id: 'e', slug: 'dec19', name: 'December Circuit', status: 'open', event_date: '2026-12-19', challenges: ['plank', 'run'], results_published_at: '2026-12-19T22:00:00Z', results_published_by: 'Jo' },
  results: [
    { id: 'a', challenge: 'run', name: 'Ben S.', value: 80, entered_by: 'Jo', entered_at: 't' },
    { id: 'b', challenge: 'run', name: null, value: 75 },
    { id: 'c', challenge: 'plank', name: 'Trey', value: 230 },
    { id: 'd', challenge: 'squats', name: 'Off the event', value: 50 },
  ],
  claims: [{ id: 'm', created_at: 't', status: 'new', name: 'Dana L.', result_id: 'b', challenge: 'run', value: 75 }],
  records: [{ challenge: 'run', name: 'David H.', value: 66, record_date: '2025-11-09' }, { challenge: 'plank', name: 'Trey', value: 223, record_date: '2026-10-14', result_id: null }],
  suggestions: ['Ben S.', 'Trey', 3],
};

test('the Results screen: the event\'s challenges in order, best first, the record and the result that beats it', () => {
  const s = resultsScreenOf(SCREEN);
  assert.deepEqual(s.event.challenges, ['plank', 'run']);
  assert.equal(s.event.published, true);
  assert.equal(s.count, 3, 'a result on a challenge taken off the event is not counted');
  assert.deepEqual(s.challenges.map((c) => c.id), ['plank', 'run']);
  const run = s.challenges[1];
  assert.deepEqual(run.results.map((r) => [r.place, r.name, r.shown]), [[1, null, '1:15'], [2, 'Ben S.', '1:20']]);
  assert.equal(run.record_offer, null, '1:20 does not beat 1:06, and the unclaimed 1:15 is never offered');
  assert.equal(s.challenges[0].record_offer, 'c', 'the plank: 3:50 beats 3:43');
  assert.deepEqual(s.claims, [{ id: 'm', received_at: 't', status: 'new', name: 'Dana L.', result_id: 'b', challenge: 'run', value: 75, shown: '1:15' }]);
  assert.deepEqual(s.suggestions, ['Ben S.', 'Trey']);
  assert.equal(resultsScreenOf({ ...SCREEN, event: { ...SCREEN.event, status: 'draft' } }).challenges[0].record_offer, null, 'a draft is not published');
  assert.deepEqual(recordsOf([{ challenge: 'plank', name: 'T', value: 1 }, { challenge: 'run', name: 'D', value: 2 }, { challenge: 'x' }]).map((r) => r.challenge), ['run', 'plank']);
});

const PUBLIC = {
  events: [
    {
      slug: 'sep12', name: 'September Circuit', event_date: '2026-09-12', challenges: ['run'],
      results: [{ id: 'r1', challenge: 'run', name: 'Jordan A.', value: 70, email: 'leak@example.com', full_name: 'Jordan Archer', entered_by: 'Jo' }],
      status: 'past', capacity: 80, registrations: 12,
    },
    {
      slug: 'oct14', name: 'October Circuit', event_date: '2026-10-14', challenges: ['squats', 'run'],
      results: [
        { id: 'r2', challenge: 'squats', name: null, value: 52 },
        { id: 'r3', challenge: 'squats', name: 'Ben S.', value: 55 },
        { id: 'r4', challenge: 'pushups', name: 'Off', value: 10 },
      ],
    },
  ],
  records: [
    { challenge: 'plank', name: 'Trey', value: 223, record_date: '2026-10-14', set_by: 'Sasha', event_id: 'x' },
    { challenge: 'run', name: 'David H.', value: 66, record_date: '2025-11-09' },
  ],
  claims: [{ name: 'Dana L.' }],
};

test('GET /api/results: newest first, best first, only the public keys; unclaimed names are null', () => {
  const p = publicResultsOf(PUBLIC);
  assert.deepEqual(Object.keys(p), ['events', 'records'], 'no claims');
  assert.deepEqual(p.events.map((e) => e.slug), ['oct14', 'sep12']);
  assert.deepEqual(p.events[0], {
    slug: 'oct14', name: 'October Circuit', date: '2026-10-14',
    challenges: [{ challenge: 'squats', results: [{ id: 'r3', name: 'Ben S.', value: 55, shown: '55' }, { id: 'r2', name: null, value: 52, shown: '52' }] }],
  });
  assert.deepEqual(p.records, [
    { challenge: 'run', name: 'David H.', value: 66, shown: '1:06', date: '2025-11-09' },
    { challenge: 'plank', name: 'Trey', value: 223, shown: '3:43', date: '2026-10-14' },
  ]);
  const text = JSON.stringify(p);
  for (const leak of ['leak@example.com', 'Jordan Archer', 'entered_by', 'Jo"', 'status', 'capacity', 'registrations', 'Sasha', 'Dana', 'Off']) {
    assert.ok(!text.includes(leak), leak);
  }
  assert.deepEqual(publicResultsOf(null), { events: [], records: [] });
});

test('GET /api/results: GET only, kept by the CDN with its tag, and a plain 500 with a code in the log when the database fails', async () => {
  const ok = await handleResults(new Request('https://x.test/api/results'), async () => PUBLIC);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  assert.equal(ok.headers.get('vercel-cdn-cache-control'), 'public, max-age=60, stale-while-revalidate=300, stale-if-error=86400');
  assert.equal(ok.headers.get('vercel-cache-tag'), 'results');
  for (const q of ['?x=1', '?', '?dpl=abc']) {
    const asked = await handleResults(new Request('https://x.test/api/results' + q), async () => PUBLIC);
    assert.equal(asked.headers.get('cache-control'), 'no-store', 'any query string: ' + q);
    assert.equal(asked.headers.get('vercel-cdn-cache-control'), null);
    assert.equal(asked.headers.get('vercel-cache-tag'), null);
  }
  assert.equal((await ok.json()).events.length, 2);
  const post = await handleResults(new Request('https://x.test/api/results', { method: 'POST' }), async () => PUBLIC);
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET');
  const lines = [];
  const was = console.error;
  console.error = (...a) => lines.push(a.join(' '));
  try {
    const down = await handleResults(new Request('https://x.test/api/results'), async () => { throw Object.assign(new Error('Ben S. ben@example.com'), { code: 'PGRST301' }); });
    assert.equal(down.status, 500);
    assert.equal(down.headers.get('cache-control'), 'no-store');
    assert.equal((await down.json()).error.code, 'unavailable');
  } finally {
    console.error = was;
  }
  assert.deepEqual(lines, ['results: could not read results: PGRST301']);
});

// ---------------------------------------------------------------- claims from the public board

const claim = (over = {}) => ({ request_id: RID, kind: 'claim', name: 'Dana L.', details: { result_id: R1 }, website: '', ...over });

test('a claim: a name by the results\' rules and a result id, nothing else', () => {
  const r = validateMessage(claim({ name: '  Dana   L. ' }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { requestId: RID, kind: 'claim', eventSlug: null, name: 'Dana L.', email: null, phone: null, body: null, details: { result_id: R1 }, answers: [] }, 'a claim asks no questions (step 15)');
  const bad = [
    [{ answers: { shirt: 'md' } }, 'invalid_claim', 'answers'],
    [{ site_version: 3 }, 'invalid_claim', 'site_version'],
    [{ name: '' }, 'invalid_name', 'name'],
    [{ name: 'n'.repeat(41) }, 'name_too_long', 'name'],
    [{ email: 'dana@example.com' }, 'invalid_claim', 'email'],
    [{ phone: '904 555 0100' }, 'invalid_claim', 'phone'],
    [{ message: 'it was me' }, 'invalid_claim', 'message'],
    [{ event: 'dec19' }, 'invalid_claim', 'event'],
    [{ details: {} }, 'invalid_details', 'details'],
    [{ details: { result_id: 'x' } }, 'invalid_details', 'details'],
    [{ details: { result_id: R1, challenge: 'run' } }, 'invalid_details', 'details'],
    [{ details: null }, 'invalid_details', 'details'],
  ];
  for (const [over, code, field] of bad) {
    const x = validateMessage(claim(over));
    assert.equal(x.ok, false, JSON.stringify(over));
    assert.equal(x.error.code, code, JSON.stringify(over));
    assert.equal(x.error.field, field, JSON.stringify(over));
  }
});

test('the claim notice: the event, challenge, result and claimed name; no Reply line', () => {
  const n = teamNotice({
    id: 'm1', kind: 'claim', created_at: '2026-12-19T23:05:00Z', from_name: 'Pat Q', from_email: null, from_phone: null, body: null,
    details: { result_id: R1, challenge: 'run', value: 81 }, event: { id: 'e', slug: 'dec19', name: 'December Circuit', event_date: '2026-12-19' },
    pass_code: null, notice_sent_to: [],
  });
  assert.equal(n.subject, '[Sunset Circuit] Result claim from Pat Q');
  assert.match(n.text, /Event: December Circuit, Sat Dec 19/);
  assert.match(n.text, /Challenge: 400m Run/);
  assert.match(n.text, /Result: 1:21/);
  assert.match(n.text, /Claimed name: Pat Q/);
  assert.match(n.text, /Results screen in the team portal/);
  assert.doesNotMatch(n.text, /Reply/);
  assert.match(n.html, /Claimed name/);
  const evil = teamNotice({ kind: 'claim', created_at: '2026-12-19T23:05:00Z', from_name: '<b>Pat</b>', details: {}, event: null });
  assert.ok(!evil.html.includes('<b>Pat</b>'), 'escaped');
  assert.match(evil.text, /Event: \(not given\)/);
});
