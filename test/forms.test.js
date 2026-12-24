// The forms' questions (step 15): lib/forms.js (which questions apply, reading answers, the version a form is sent
// from, the waiver), schema 4 (the document's forms, the upgrade from 3, the change count), the sign-up's and the
// messages' answers, the team notice's answers, and Editor Mode's pure question helpers (editor-core.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { pageWindow } from './site-window.js';
import {
  questionsFor, readAnswers, shownOf, readSiteVersion, versionState, waiverOf, waiverSha, formQuestions,
  resolveFormVersion, answersOf, isRealDay, FORM_CHANGED, PREVIEW_ONLY, PREVIEW_ONLY_MESSAGE, LIVE_GRACE_MS,
} from '../lib/forms.js';
import { specJson, SCHEMA, FORMS, QUESTIONS_MAX } from '../lib/site/spec.js';
import { defaultDocument } from '../lib/site/default.js';
import { validate, countChanges } from '../lib/site/schema.js';
import { upgrade } from '../lib/site/upgrade.js';
import { validateSignup } from '../lib/signup.js';
import { validateMessage } from '../lib/messages.js';
import { teamNotice, answerRows } from '../lib/email-templates.js';

const plain = (v) => JSON.parse(JSON.stringify(v));
const codeOf = (r) => (r.ok ? null : r.error.code);
const fieldOf = (r) => (r.ok ? null : r.error.field);

// A sign-up form with every kind of scope, and a question of every type.
const SHIRT = { id: 'shirt', label: 'T-shirt size', type: 'choice', required: true, ask: 'person', people: 'everyone', events: [], options: [{ id: 'sm', label: 'S' }, { id: 'md', label: 'M' }, { id: 'lg', label: 'L' }] };
const SCHOOL = { id: 'school', label: 'School', type: 'short', required: false, ask: 'person', people: 'youth', events: [] };
const JOB = { id: 'job', label: 'Job', type: 'short', required: false, ask: 'person', people: 'adults', events: [] };
const HEARD = { id: 'heard', label: 'How did you hear about us?', type: 'choices', required: false, ask: 'signup', events: [], options: [{ id: 'friend', label: 'A friend' }, { id: 'radio', label: 'Radio' }, { id: 'web', label: 'The web' }] };
const JAN = { id: 'jan-only', label: 'Parking pass?', type: 'tick', required: false, ask: 'signup', events: ['jan16'] };
const YEARS = { id: 'years', label: 'Years running', type: 'number', required: false, ask: 'signup', events: [], min: 0, max: 80 };
const RULES = { id: 'rules', label: 'I read the course rules', type: 'tick', required: true, ask: 'signup', events: [] };
const SIGNUP = { questions: [SHIRT, SCHOOL, JOB, HEARD, JAN, YEARS, RULES] };

test('questionsFor: once per sign-up, for each person by division, and only on the events named', () => {
  const ids = (list) => list.map((q) => q.id);
  assert.deepEqual(ids(questionsFor(SIGNUP, { event: 'dec19' })), ['heard', 'years', 'rules']);
  assert.deepEqual(ids(questionsFor(SIGNUP, { event: 'jan16' })), ['heard', 'jan-only', 'years', 'rules']);
  assert.deepEqual(ids(questionsFor(SIGNUP, { event: 'dec19', division: 'adult' })), ['shirt', 'job']);
  assert.deepEqual(ids(questionsFor(SIGNUP, { event: 'dec19', division: 'youth' })), ['shirt', 'school']);
  assert.deepEqual(ids(questionsFor(SIGNUP.questions, { division: 'YOUTH' })), ['shirt', 'school'], 'a list, and any case');
  // the other forms have no ask: every question, once
  assert.deepEqual(ids(questionsFor({ questions: [{ id: 'a', type: 'short' }, { id: 'b', type: 'tick' }] }, {})), ['a', 'b']);
  assert.deepEqual(questionsFor(null), []);
  assert.deepEqual(questionsFor({ questions: [null, 3] }), []);
});

test('readAnswers: every type, required or not, in the questions\' order with the answer in words', () => {
  const qs = questionsFor(SIGNUP, { event: 'dec19' });
  const r = readAnswers(qs, { rules: true, heard: ['web', 'friend'], years: 4 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, [
    { id: 'heard', label: 'How did you hear about us?', type: 'choices', value: ['friend', 'web'], shown: 'A friend; The web' },
    { id: 'years', label: 'Years running', type: 'number', value: 4, shown: '4' },
    { id: 'rules', label: 'I read the course rules', type: 'tick', value: true, shown: 'Yes' },
  ]);
  // not answered: saved as asked, shown ''
  const blank = readAnswers([HEARD, YEARS, { ...RULES, required: false }], {});
  assert.deepEqual(blank.value.map((a) => [a.value, a.shown]), [[[], ''], [null, ''], [false, 'No']]);
  // required
  assert.equal(codeOf(readAnswers([RULES], {})), 'answer_required');
  assert.equal(readAnswers([RULES], { rules: false }).error.message, 'Tick this box to go on.');
  assert.equal(codeOf(readAnswers([{ ...HEARD, required: true }], { heard: [] })), 'answer_required');
  assert.equal(codeOf(readAnswers([SHIRT], { shirt: '' })), 'answer_required');
  assert.equal(fieldOf(readAnswers([SHIRT], {}, 'people.1.answers')), 'people.1.answers.shirt');
  // the options and the ranges
  assert.equal(codeOf(readAnswers([SHIRT], { shirt: 'xl' })), 'invalid_answer');
  assert.equal(codeOf(readAnswers([HEARD], { heard: ['friend', 'friend'] })), 'invalid_answer');
  assert.equal(codeOf(readAnswers([HEARD], { heard: 'friend' })), 'invalid_answer');
  assert.equal(readAnswers([YEARS], { years: 81 }).error.message, 'Use a number from 0 to 80.');
  assert.equal(codeOf(readAnswers([YEARS], { years: 1.5 })), 'invalid_answer');
  assert.equal(codeOf(readAnswers([YEARS], { years: '4' })), 'invalid_answer', 'a number is sent as a number');
  const day = { id: 'day', label: 'Best day', type: 'date', required: false, from: '2027-01-01', to: '2027-12-31' };
  assert.equal(readAnswers([day], { day: '2027-02-28' }).value[0].shown, '2027-02-28');
  assert.equal(codeOf(readAnswers([day], { day: '2027-02-30' })), 'invalid_answer');
  assert.equal(readAnswers([day], { day: '2026-12-31' }).error.message, 'Use a date from 2027-01-01 to 2027-12-31.');
  // text: cleaned, limited
  const short = { id: 's', label: 'S', type: 'short', required: false };
  const long = { id: 'l', label: 'L', type: 'long', required: false };
  assert.equal(readAnswers([short], { s: '  two   words ' }).value[0].value, 'two words');
  assert.equal(readAnswers([long], { l: 'a\r\nb' }).value[0].value, 'a\nb');
  assert.equal(codeOf(readAnswers([short], { s: 'x'.repeat(121) })), 'answer_too_long');
  assert.equal(codeOf(readAnswers([long], { l: 'x'.repeat(1001) })), 'answer_too_long');
  assert.equal(codeOf(readAnswers([short], { s: 3 })), 'invalid_answer');
  // a question the version does not ask is the form having changed
  const gone = readAnswers(qs, { rules: true, shirt: 'md' });
  assert.equal(codeOf(gone), 'form_changed');
  assert.equal(fieldOf(gone), 'answers.shirt');
  assert.equal(gone.error.message, FORM_CHANGED);
  assert.equal(codeOf(readAnswers(qs, ['x'])), 'invalid_answers');
  assert.equal(readAnswers([], undefined).ok, true);
  assert.equal(shownOf(SHIRT, null), '');
});

test('the sign-up checks each person\'s answers on step 1 and the sign-up\'s on step 2, against the form passed in', () => {
  const body = (over = {}) => ({
    request_id: '0b8f6a2e-3c1d-4e5f-9a7b-1c2d3e4f5a6b', event: 'dec19',
    people: [{ name: 'Ana Ruiz', division: 'adult', answers: { shirt: 'md' } }, { name: 'Leo Ruiz', division: 'youth', answers: { shirt: 'sm', school: 'Fletcher' } }],
    email: 'ana@example.com', phone: '', news_opt_in: false, waiver_agreed: true, waiver_name: 'Ana Ruiz', guardian_confirmed: true,
    photo_permission: true, privacy_note: '', website: '', answers: { rules: true, heard: ['friend'] }, ...over,
  });
  const ok = validateSignup(body(), { form: SIGNUP });
  assert.equal(ok.ok, true, JSON.stringify(ok.error));
  assert.deepEqual(ok.value.people[0].answers.map((a) => [a.id, a.shown]), [['shirt', 'M'], ['job', '']]);
  assert.deepEqual(ok.value.people[1].answers.map((a) => [a.id, a.shown]), [['shirt', 'S'], ['school', 'Fletcher']]);
  assert.deepEqual(ok.value.answers.map((a) => a.id), ['heard', 'years', 'rules']);
  // a youth-only answer for an adult, or a question asked only in January
  assert.equal(fieldOf(validateSignup(body({ people: [{ name: 'Ana Ruiz', division: 'adult', answers: { shirt: 'md', school: 'x' } }] }), { form: SIGNUP })), 'people.0.answers.school');
  assert.equal(fieldOf(validateSignup(body({ answers: { rules: true, 'jan-only': true } }), { form: SIGNUP })), 'answers.jan-only');
  assert.equal(fieldOf(validateSignup(body({ people: [{ name: 'Ana Ruiz', division: 'adult' }] }), { form: SIGNUP })), 'people.0.answers.shirt', 'step 1 comes first');
  assert.equal(fieldOf(validateSignup(body({ answers: {} }), { form: SIGNUP })), 'answers.rules');
  // with no questions, no answer may be sent; with none sent, it is as before
  assert.equal(codeOf(validateSignup(body(), { form: { questions: [] } })), 'form_changed');
  const before = validateSignup(body({ people: [{ name: 'Ana Ruiz', division: 'adult' }], answers: undefined }));
  assert.equal(before.ok, true);
  assert.deepEqual(before.value.answers, []);
});

test('messages: booking, volunteer and contact answers, read after their own fields', () => {
  const form = { questions: [{ id: 'budget', label: 'Budget', type: 'short', required: true }] };
  const msg = { request_id: '0B8F6A2E-3C1D-4E5F-9A7B-1C2D3E4F5A6B', kind: 'contact', name: 'Ana Ruiz', email: 'ana@sunsetfamily.org', message: 'Hi', website: '' };
  assert.equal(fieldOf(validateMessage(msg, { form })), 'answers.budget');
  assert.equal(fieldOf(validateMessage({ ...msg, email: 'nope' }, { form })), 'email', 'the form\'s own fields first');
  const r = validateMessage({ ...msg, answers: { budget: 'About $500' } }, { form });
  assert.deepEqual(r.value.answers, [{ id: 'budget', label: 'Budget', type: 'short', value: 'About $500', shown: 'About $500' }]);
  assert.equal(codeOf(validateMessage({ ...msg, answers: { budget: 'x' } })), 'form_changed', 'no form, no answers');
});

test('readSiteVersion and versionState: live, within 24 hours of the next publish, older, never published, the default', () => {
  assert.deepEqual(readSiteVersion(undefined), { ok: true, value: null });
  assert.deepEqual(readSiteVersion(0), { ok: true, value: 0 });
  assert.deepEqual(readSiteVersion(7), { ok: true, value: 7 });
  for (const bad of [-1, 1.5, '7', true, 2147483648]) assert.equal(codeOf(readSiteVersion(bad)), 'invalid_site_version', String(bad));
  const now = Date.parse('2026-12-13T12:00:00Z');
  const doc = { schema: 4 };
  assert.deepEqual(versionState({ number: 7, doc, live_until: null }, { now }), { ok: true, number: 7, doc });
  const justAfter = versionState({ number: 6, doc, live_until: new Date(now - LIVE_GRACE_MS + 60000).toISOString() }, { now });
  assert.equal(justAfter.ok, true, 'a tab left open across a publish still sends');
  const older = versionState({ number: 5, doc, live_until: new Date(now - LIVE_GRACE_MS - 60000).toISOString() }, { now });
  assert.equal(older.status, 409);
  assert.equal(older.error.code, 'form_changed');
  assert.equal(older.error.field, 'site_version');
  const pg = versionState({ number: 6, doc, live_until: '2026-12-13 08:00:00.123+00' }, { now });
  assert.equal(pg.ok, true, 'Postgres\'s own way of writing a time');
  const draft = versionState(null, { exists: true, now });
  assert.deepEqual([draft.status, draft.error.code, draft.error.message], [409, 'preview_only', PREVIEW_ONLY]);
  assert.equal(versionState(null, { exists: true, kind: 'message' }).error.message, PREVIEW_ONLY_MESSAGE);
  assert.equal(versionState(null, { exists: false }).error.code, 'form_changed');
  assert.deepEqual(versionState({ number: 0, doc: null, live_until: null }), { ok: true, number: 0, doc: null }, 'the default document');
});

test('resolveFormVersion: the document upgraded, the default for 0, exists asked only when the version is not answered', async () => {
  const asked = [];
  const read = async (n) => (n === 3 ? { number: 3, doc: { ...plain(defaultDocument()), schema: 3, forms: undefined }, live_until: null } : n === 0 ? { number: 0, doc: null, live_until: null } : null);
  const exists = async (n) => { asked.push(n); return n === 9; };
  const three = await resolveFormVersion(3, { read, exists });
  assert.equal(three.ok, true);
  assert.equal(three.doc.schema, SCHEMA);
  assert.deepEqual(three.doc.forms.signup, { questions: [] });
  const zero = await resolveFormVersion(0, { read, exists });
  assert.deepEqual(zero.doc.forms, plain(defaultDocument()).forms);
  assert.equal((await resolveFormVersion(9, { read, exists })).error.code, 'preview_only');
  assert.equal((await resolveFormVersion(8, { read, exists })).error.code, 'form_changed');
  assert.deepEqual(asked, [9, 8]);
  await assert.rejects(resolveFormVersion(1, { read: async () => { throw new Error('down'); }, exists }), /down/);
});

test('the waiver: the words as step 3 shows them, the event filled in, and a sha256 over [title, text, full]', () => {
  const doc = plain(defaultDocument());
  const w = waiverOf(doc, 'December Circuit');
  assert.ok(w.title.includes('December Circuit') || !doc.words['signup.step3.waiver.title'].includes('{event}'));
  assert.equal(w.text, doc.words['signup.step3.waiver.text']);
  assert.equal(w.full, doc.words['signup.step3.waiver.full']);
  const expected = createHash('sha256').update(JSON.stringify([w.title, w.text, w.full]), 'utf8').digest('hex');
  assert.equal(w.sha256, expected);
  assert.equal(waiverSha('a', 'b', 'c'), waiverSha('a', 'b', 'c'));
  assert.notEqual(waiverSha('a', 'b', 'c'), waiverSha('a', 'bc', ''), 'the parts are kept apart');
  // A change to any of the three is a new waiver; a change elsewhere is not.
  const other = plain(doc);
  other.words['hero.kicker'] = 'Somewhere else';
  assert.equal(waiverOf(other, 'December Circuit').sha256, w.sha256);
  other.words['signup.step3.waiver.full'] += ' One more line.';
  assert.notEqual(waiverOf(other, 'December Circuit').sha256, w.sha256);
});

test('answersOf: saved answers as the portal reads them, anything else left out', () => {
  assert.deepEqual(answersOf([{ id: 'a', label: 'A', type: 'tick', value: true, shown: 'Yes' }, null, { label: 'no id' }, { id: 'b' }]), [
    { id: 'a', label: 'A', type: 'tick', value: true, shown: 'Yes' },
    { id: 'b', label: 'b', type: 'short', value: null, shown: '' },
  ]);
  assert.deepEqual(answersOf(null), []);
  assert.equal(isRealDay('2028-02-29'), true);
  assert.equal(isRealDay('2027-02-29'), false);
});

// ---------------------------------------------------------------- schema 4

test('schema 4: the default has four empty forms, and a schema 3 document comes up with them', () => {
  const def = plain(defaultDocument());
  assert.equal(SCHEMA, 14, 'step 25 made it 5 (the waitlist\'s words), step 28 6 (the colour sets), step 37 7 (the words 0.6 left out), step 39 8 (the social links and the sponsors), step 40 9 (the flyers\' words), step 41 10 (the podcast), step 43 11 (the design notes go), step 46 12 (the last words from the build), step 50 13 (the names of the states of the pay page, and its receipt), step 51 14 (paying in bitcoin)');
  assert.equal(def.schema, SCHEMA);
  assert.deepEqual(def.forms, { signup: { questions: [] }, booking: { questions: [] }, volunteer: { questions: [] }, contact: { questions: [] } });
  assert.deepEqual(FORMS, ['signup', 'booking', 'volunteer', 'contact']);
  const three = plain(def);
  three.schema = 3;
  delete three.forms;
  const up = upgrade(three);
  assert.equal(up.schema, SCHEMA);
  assert.deepEqual(up.forms, def.forms);
  assert.equal(validate(up).ok, true);
  assert.deepEqual(upgrade(def), def, 'a current document passes unchanged');
  assert.deepEqual(formQuestions(up, 'signup'), []);
  assert.deepEqual(formQuestions(null, 'signup'), []);
});

test('schema 4: the validator\'s codes for questions', () => {
  const base = () => { const d = plain(defaultDocument()); d.forms.signup.questions = [plain(SHIRT), plain(HEARD)]; d.forms.contact.questions = [{ id: 'when', label: 'When?', type: 'date', required: false, from: '2027-01-01', to: '2027-12-31' }]; return d; };
  assert.equal(validate(base()).ok, true, JSON.stringify(validate(base()).errors));
  const codes = (mut) => { const d = base(); mut(d); const r = validate(d); return r.errors.map((e) => `${e.code} ${e.path}`); };
  assert.ok(codes((d) => { d.forms.booking.questions = Array.from({ length: QUESTIONS_MAX + 1 }, (_, i) => ({ id: 'q-' + i, label: 'Q', type: 'short', required: false })); }).includes('too_many_questions /forms/booking/questions'));
  assert.ok(codes((d) => { d.forms.signup.questions[0].id = 'Shirt'; }).includes('bad_question_id /forms/signup/questions/0/id'));
  assert.ok(codes((d) => { d.forms.signup.questions[1].id = 'shirt'; }).includes('duplicate_question /forms/signup/questions/1/id'));
  assert.ok(codes((d) => { d.forms.signup.questions[0].type = 'upload'; }).some((c) => c.startsWith('bad_question_type')));
  assert.ok(codes((d) => { d.forms.signup.questions[0].options = [{ id: 'sm', label: 'S' }]; }).includes('bad_options /forms/signup/questions/0/options'));
  assert.ok(codes((d) => { d.forms.signup.questions[0].options[1].id = 'sm'; }).includes('duplicate_option /forms/signup/questions/0/options/1/id'));
  assert.ok(codes((d) => { d.forms.contact.questions[0].to = '2026-12-31'; }).includes('bad_range /forms/contact/questions/0/to'));
  assert.ok(codes((d) => { d.forms.contact.questions[0].min = 3; }).includes('bad_range /forms/contact/questions/0/min'));
  assert.ok(codes((d) => { d.forms.contact.questions[0].ask = 'signup'; }).includes('bad_scope /forms/contact/questions/0/ask'));
  assert.ok(codes((d) => { d.forms.signup.questions[1].people = 'youth'; }).includes('bad_scope /forms/signup/questions/1/people'), 'only a question asked for each person says who');
  assert.ok(codes((d) => { d.forms.signup.questions[0].people = 'kids'; }).includes('bad_scope /forms/signup/questions/0/people'));
  assert.ok(codes((d) => { d.forms.signup.questions[0].events = ['Dec 19']; }).includes('bad_scope /forms/signup/questions/0/events/0'));
  assert.ok(codes((d) => { d.forms.signup.questions[0].events = Array.from({ length: 21 }, (_, i) => 'ev' + i); }).includes('bad_scope /forms/signup/questions/0/events'));
  assert.ok(codes((d) => { d.forms.signup.questions[0].help = '==gold=='; }).length > 0, 'help is bold and links only');
  assert.ok(codes((d) => { d.forms.signup.questions[0].label = 'two\nlines'; }).length > 0);
  assert.ok(codes((d) => { delete d.forms.contact; }).length > 0, 'all four forms');
});

test('countChanges: the forms count as one key, like site_changed_keys', () => {
  const a = plain(defaultDocument());
  const b = plain(a);
  b.forms.signup.questions = [plain(SHIRT)];
  b.forms.contact.questions = [{ id: 'when', label: 'When?', type: 'date', required: false }];
  assert.equal(countChanges(a, b), 1);
  b.words['hero.kicker'] = 'Changed';
  assert.equal(countChanges(a, b), 2);
  assert.equal(countChanges(a, plain(a)), 0);
});

test('specJson describes the forms for the Editor', () => {
  const s = plain(specJson());
  assert.deepEqual(s.forms, FORMS);
  assert.equal(s.form_names.signup, 'Sign-up');
  assert.deepEqual(s.question_types, ['short', 'long', 'choice', 'choices', 'tick', 'number', 'date']);
  for (const t of s.question_types) assert.ok(s.question_type_info[t].label && s.question_type_info[t].line, t);
  assert.equal(s.questions_max, 10);
  assert.deepEqual(s.ask, ['signup', 'person']);
  assert.deepEqual(s.people, ['everyone', 'adults', 'youth']);
  assert.equal(s.question_limits.options_max, 20);
});

// ---------------------------------------------------------------- the team's notice

test('the team notice shows the answers, escaped, under the message', () => {
  const m = {
    id: 'm1', kind: 'contact', from_name: 'Ana', from_email: 'ana@example.com', from_phone: null, body: 'Hi', details: {}, created_at: '2026-12-13T15:00:00Z',
    answers: [{ id: 'when', label: 'Best <day>', type: 'date', value: '2027-01-02', shown: '2027-01-02' }, { id: 'more', label: 'More', type: 'long', value: null, shown: '' }, { id: 'x', label: 'Note', type: 'short', value: '<b>', shown: '<script>' }],
  };
  const e = teamNotice(m);
  assert.ok(e.text.includes('Answers'));
  assert.ok(e.text.includes('Best <day>: 2027-01-02'));
  assert.ok(e.html.includes('Best &lt;day&gt;'));
  assert.ok(e.html.includes('&lt;script&gt;'));
  assert.ok(!e.html.includes('<script>'));
  assert.deepEqual(answerRows(m.answers).map((r) => r[0]), ['Best <day>', 'More', 'Note']);
  const none = teamNotice({ ...m, answers: [] });
  assert.ok(!none.text.includes('Answers'), 'no questions: the notice is as before');
});

// ---------------------------------------------------------------- Editor Mode's question helpers

const context = pageWindow(); // the shared globals the portal loads before Editor Mode
vm.runInNewContext(readFileSync(new URL('../public/admin/editor-core.js', import.meta.url), 'utf8'), context);
vm.runInNewContext(readFileSync(new URL('../public/admin/editor-tools.js', import.meta.url), 'utf8'), context);
const C = context.SCEDITCORE;
const SPEC = plain(specJson());
const DEF = plain(defaultDocument());

test('Editor: a group per form after the lists, each with its questions field', () => {
  const m = C.build(SPEC, DEF);
  const forms = m.groups.filter((g) => g.part === 'forms').map((g) => [g.id, g.label, g.words]);
  assert.deepEqual(plain(forms), [['form-signup', 'Sign-up', 'window-signup'], ['form-booking', 'Booking request', 'window-booking'],
    ['form-volunteer', 'Volunteer', 'window-volunteer'], ['form-contact', 'Message the team', 'window-contact']]);
  const ids = m.groups.map((g) => g.id);
  assert.ok(ids.indexOf('form-signup') > ids.lastIndexOf(ids.find((id) => id.startsWith('list-'))));
  assert.ok(ids.indexOf('form-contact') < ids.indexOf('sharing'));
  const f = m.fields['/forms/signup/questions'];
  assert.equal(f.kind, 'questions');
  assert.equal(f.group, 'form-signup');
  assert.deepEqual(plain(f.path), ['forms', 'signup', 'questions']);
});

test('Editor: ids from the first label, never clashing; a new question; a new type; a copy; where it is asked', () => {
  assert.equal(C.questionId('T-shirt size', []), 't-shirt-size');
  assert.equal(C.questionId('T-shirt size', ['t-shirt-size']), 't-shirt-size-2');
  assert.equal(C.questionId('5K time', []), 'question-5k-time');
  assert.equal(C.questionId('', []), 'question');
  assert.equal(C.optionId('S', []), 'option-s');
  assert.equal(C.optionId('Café olé', []), 'cafe-ole');
  assert.ok(/^[a-z][a-z0-9-]{1,31}$/.test(C.questionId('x'.repeat(80), [])));
  const q = plain(C.newQuestion(SPEC, 'signup', 'choice', ['new-question']));
  assert.deepEqual(q, { id: 'new-question-2', label: 'New question', type: 'choice', required: false, options: [{ id: 'option-1', label: 'Option 1' }, { id: 'option-2', label: 'Option 2' }], ask: 'signup', events: [] });
  assert.deepEqual(plain(C.newQuestion(SPEC, 'contact', 'tick', [])), { id: 'new-question', label: 'New question', type: 'tick', required: false });
  const n = plain(C.retype('contact', { id: 'n', label: 'N', type: 'number', required: false, min: 1, max: 5 }, 'date'));
  assert.deepEqual(n, { id: 'n', label: 'N', type: 'date', required: false });
  assert.deepEqual(plain(C.retype('signup', SHIRT, 'short')).options, undefined);
  assert.deepEqual(plain(C.retype('signup', SHIRT, 'choices')).options, SHIRT.options, 'the options stay');
  const copy = plain(C.duplicateQuestion([SHIRT, HEARD], 0));
  assert.deepEqual(copy.map((x) => x.id), ['shirt', 't-shirt-size-copy', 'heard']);
  assert.equal(copy[1].label, 'T-shirt size (copy)');
  assert.equal(C.scopeText(SPEC, 'signup', SHIRT), 'Each person · every event');
  assert.equal(C.scopeText(SPEC, 'signup', SCHOOL), 'Each person: youth only · every event');
  assert.equal(C.scopeText(SPEC, 'signup', JAN), 'Once per sign-up · jan16');
  assert.equal(C.scopeText(SPEC, 'booking', { id: 'a' }), '');
  // every new question passes the server's checks
  for (const form of FORMS) for (const t of SPEC.question_types) {
    const d = plain(DEF);
    d.forms[form].questions = [plain(C.newQuestion(SPEC, form, t, []))];
    assert.equal(validate(d).ok, true, `${form} ${t}: ${JSON.stringify(validate(d).errors)}`);
  }
});

test('Editor: the checks before a save, the changes list\'s lines, the waiver, and finding a question', () => {
  const m = C.build(SPEC, DEF);
  const f = m.fields['/forms/signup/questions'];
  const bad = plain(C.checkQuestions(SPEC, f, [{ ...SHIRT, label: '' }, { ...HEARD, id: 'shirt', options: [{ id: 'a', label: 'A' }] }, { ...YEARS, min: 9, max: 2 }]));
  assert.deepEqual(bad.map((e) => e.pointer), ['/forms/signup/questions/0/label', '/forms/signup/questions/1/id', '/forms/signup/questions/1/options',
    '/forms/signup/questions/1/options/0/id', '/forms/signup/questions/2/max']);
  assert.deepEqual(plain(C.checkQuestions(SPEC, f, [SHIRT, HEARD])), []);
  const d = plain(DEF);
  d.forms.signup.questions = [plain(SHIRT), plain(HEARD)];
  const doc2 = plain(d);
  doc2.forms.signup.questions = [{ ...plain(HEARD), label: 'Where did you hear of us?' }, plain(RULES)];
  assert.deepEqual(plain(C.formChanges(SPEC, d, doc2)).map((c) => c.label), [
    'Sign-up: question added, I read the course rules', 'Sign-up: question removed, T-shirt size', 'Sign-up: question changed, Where did you hear of us?',
  ]);
  const moved = plain(d);
  moved.forms.signup.questions = [plain(HEARD), plain(SHIRT)];
  assert.deepEqual(plain(C.formChanges(SPEC, d, moved)).map((c) => [c.label, c.group]), [['Sign-up: questions reordered', 'form-signup']]);
  const reordered = plain(d);
  reordered.forms.signup.questions[0] = Object.fromEntries(Object.entries(SHIRT).reverse());
  assert.deepEqual(plain(C.formChanges(SPEC, d, reordered)), [], 'key order is never a change');
  assert.equal(C.changeCount(C.changes(C.build(SPEC, doc2), d, doc2)), 3);
  assert.equal(C.waiverChanged(DEF, DEF), false);
  const w = plain(DEF);
  w.words['signup.step3.waiver.text'] = 'New words.';
  assert.equal(C.waiverChanged(DEF, w), true);
  const found = plain(C.search(C.build(SPEC, d), d, 'friend'));
  assert.ok(found.some((r) => r.id === '/forms/signup/questions' && r.path.join('/') === 'forms/signup/questions/1/options/0/label'), JSON.stringify(found));
  assert.ok(plain(C.search(C.build(SPEC, d), d, 't-shirt')).some((r) => r.group === 'form-signup'));
});

// ---------------------------------------------------------------- the pages

test('the home page\'s block carries the forms and the version; the gallery and the pay page carry neither', async () => {
  const { render } = await import('../lib/site/render.js');
  const { loadTemplates } = await import('../lib/site/templates.js');
  const block = (html) => JSON.parse(/<script type="application\/json" id="sc-site">([\s\S]*?)<\/script>/.exec(html)[1]);
  const d = plain(defaultDocument());
  d.forms.signup.questions = [plain(SHIRT)];
  const home = block(render(d, 'home', { templates: loadTemplates(), version: 7 }));
  assert.equal(home.version, 7);
  assert.deepEqual(home.forms.signup.questions, [SHIRT]);
  assert.deepEqual(home.forms.contact, { questions: [] });
  for (const page of ['gallery', 'pay']) {
    const b = block(render(d, page, { templates: loadTemplates(), version: 7 }));
    assert.equal(b.forms, undefined, page);
    assert.equal(b.version, undefined, page);
  }
  assert.equal(block(render(plain(defaultDocument()), 'home', { templates: loadTemplates() })).version, 0, 'the default document is version 0');
  // The forms add no markup: the questions are drawn by ui.js when a form opens.
  const without = render(plain(defaultDocument()), 'home', { templates: loadTemplates(), version: 7 });
  const withQ = render(d, 'home', { templates: loadTemplates(), version: 7 });
  const strip = (html) => html.replace(/<script type="application\/json" id="sc-site">[\s\S]*?<\/script>/, '');
  assert.equal(strip(withQ), strip(without));
});

test('SCSITE.form and SCSITE.version read the block; an empty form when there are none', async () => {
  const { siteWindow } = await import('./site-window.js');
  const d = plain(defaultDocument());
  d.forms.booking.questions = [{ id: 'budget', label: 'Budget', type: 'short', required: true }];
  const w = siteWindow('home', d);
  assert.deepEqual(plain(w.SCSITE.form('booking')).questions.map((q) => q.id), ['budget']);
  assert.deepEqual(plain(w.SCSITE.form('contact')), { questions: [] });
  assert.deepEqual(plain(w.SCSITE.form('nope')), { questions: [] });
  const g = siteWindow('gallery', d);
  assert.deepEqual(plain(g.SCSITE.form('booking')), { questions: [] });
  assert.equal(g.SCSITE.version(), null);
});
