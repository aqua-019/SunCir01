// The site document's validator, built from the spec. Pure.
//
// validate(doc) answers { ok, errors }: every problem, each { path, code, message }, path a JSON Pointer into the
// document ("/words/hero.kicker", "/lists/faq/0/items/2/a"). It refuses an unknown or missing key, text over its
// limit or with a line break where none is allowed, a placeholder the word may not use, markup that is not closed,
// a link that is not https://, a #section on the page or one of the site's own paths, a list item missing a field,
// a duplicate list id, and a document over 256 KB.
//
// Schema 4 (step 15) adds forms: each of the four forms' questions (at most 10 a form), each with an id made from its
// first label (unique in its form), a plain one-line label, optional help (bold and links only), a known type, required
// true or false, and only the fields its type and form take: options for one or several choices (2 to 20, each id
// unique in the question), min and max for a number, from and to for a date, and on sign-up ask, people and events.
//
// Schema 3 (step 14) makes the theme { id, motion, water, sound }: a known theme and three switches, each on or off.
// From schema 6 (step 28) the id is one of the four colour sets (dusk, graphite, sunrise, high-contrast).
//
// Schema 2 (step 13) adds the sections' rules: the hero first and shown everywhere; each fixed type once, with its
// type as its id; at most 20 library sections and 31 in all, each with an id made when it was added (never one of
// RESERVED_IDS) and content that matches its type; a layout from its type's list; and the banner's days. A #<id> link
// may point to one of the fixed anchors or to a library section in the same document (hidden or not), never to a
// section the document does not have.

import { parse, placeholders } from './rich.js';
import { NETWORK_IDS, socialProblem } from '../../public/shared/social.js';
import { SERVICE_IDS, podcastProblem } from '../../public/shared/podcast.js';
import { isMonth, monthsProblem } from '../../public/shared/rules.js';
import {
  SCHEMA, THEMES, THEME_KEYS, SWITCHES, PAGES, MAX_DOC_BYTES, SECTION_TYPES, SECTION_ANCHORS, SITE_PATHS, WINDOWS, META, NAV, FOOTER,
  LISTS, WORDS, SHOW, LAYOUTS, LIBRARY, LIBRARY_MAX, SECTIONS_MAX, LIBRARY_ID_RE, RESERVED_IDS, SECTION_NAMES,
  FORMS, FORM_NAMES, QUESTION_TYPES, QUESTIONS_MAX, QUESTION_ID_RE, EVENT_SLUG_RE, QUESTION_LIMITS, ASK, PEOPLE,
} from './spec.js';

const MAX_ERRORS = 200;
const TOP = ['schema', 'theme', 'meta', 'nav', 'sections', 'words', 'lists', 'footer', 'forms'];
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Control characters other than the line break, and the Unicode line and paragraph separators.
const BAD_CHAR = /[\u0000-\u0009\u000B-\u001F\u007F\u2028\u2029]/;

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function ptr(base, key) { return base + '/' + String(key).replace(/~/g, '~0').replace(/\//g, '~1'); }
function chars(s) { return Array.from(s).length; }

// A link: https://..., a #section on the home page, or one of the site's own paths. anchors: the #sections the
// document has (the fixed anchors and its library sections' ids); without it, the fixed anchors only.
export function validUrl(s, anchors = SECTION_ANCHORS) {
  if (typeof s !== 'string') return false;
  if (anchors.includes(s) || SITE_PATHS.includes(s)) return true;
  if (s.length > 300 || !/^https:\/\//.test(s) || /[\s"'<>`\\]/.test(s)) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password;
  } catch (e) {
    return false;
  }
}

// A target: a link, or window:<name> for one of the windows. window:signup (sign-up for the featured event) is only for
// a call to action's button (signup true).
export function validTarget(s, anchors = SECTION_ANCHORS, signup = false) {
  if (signup && s === 'window:signup') return true;
  if (typeof s === 'string' && s.startsWith('window:')) return Object.prototype.hasOwnProperty.call(WINDOWS, s.slice(7));
  return validUrl(s, anchors);
}

// The #anchors a document's links may use: the 0.2 anchors and each library section's id.
export function anchorsOf(doc) {
  const out = SECTION_ANCHORS.slice();
  for (const s of (isObj(doc) && Array.isArray(doc.sections) ? doc.sections : [])) {
    if (isObj(s) && Object.prototype.hasOwnProperty.call(LIBRARY, s.type) && typeof s.id === 'string' && LIBRARY_ID_RE.test(s.id)) out.push('#' + s.id);
  }
  return out;
}

// A day as YYYY-MM-DD that exists in the calendar.
export function validDate(s) {
  const m = typeof s === 'string' ? DATE_RE.exec(s) : null;
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

// add(path, code, message) collects an error. add.anchors holds the #sections the document's links may use.
function makeCollector(anchors = SECTION_ANCHORS) {
  const errors = [];
  const add = (path, code, message) => { if (errors.length < MAX_ERRORS) errors.push({ path, code, message }); };
  add.anchors = anchors;
  return { errors, add };
}
const BAD_LINK = 'A link must start https://, or be a section on the page or one of the site\'s own paths.';

// Exactly these keys: reports unknown and missing ones. Answers false when the value is not an object.
function exactKeys(v, keys, path, label, add, optional = []) {
  if (!isObj(v)) { add(path, 'not_object', `${label}: must be a set of named fields.`); return false; }
  for (const k of Object.keys(v)) if (!keys.includes(k)) add(ptr(path, k), 'unknown_key', `${label}: has no field called "${k}".`);
  for (const k of keys) if (!(k in v) && !optional.includes(k)) add(ptr(path, k), 'missing_key', `${label}: is missing "${k}".`);
  return true;
}

// One line of text, a label or rich text. f: { kind, label, max, empty, vars, lines, count }.
function checkText(v, f, path, add) {
  const label = f.label;
  if (typeof v !== 'string') { add(path, 'not_text', `${label}: must be text.`); return; }
  if (!v.length) { if (!f.empty) add(path, 'empty', `${label}: cannot be empty.`); return; }
  if (f.max && chars(v) > f.max) add(path, 'too_long', `${label}: is longer than ${f.max} characters.`);
  if (BAD_CHAR.test(v)) add(path, 'bad_character', `${label}: holds a character that cannot be shown, such as a tab.`);
  if (v.includes('\n') && !(f.kind === 'rich' && f.lines)) add(path, 'line_break', `${label}: must be one line.`);
  const allowed = f.vars || [];
  for (const p of placeholders(v)) {
    if (!allowed.includes(p)) {
      add(path, 'bad_placeholder', allowed.length
        ? `${label}: can use ${allowed.map((x) => '{' + x + '}').join(', ')}, not {${p}}.`
        : `${label}: cannot use placeholders such as {${p}}.`);
    }
  }
  if (f.kind === 'rich') {
    const { parts, bad } = parse(v);
    for (const b of bad) {
      if (b.code === 'bad_markup') add(path, 'bad_markup', `${label}: has a ${b.mark} that is not closed.`);
      else add(path, 'bad_link', `${label}: links to "${b.href}". ${BAD_LINK}`);
    }
    for (const p of parts) {
      if (p.t === 'a' && !validUrl(p.href, add.anchors)) add(path, 'bad_link', `${label}: links to "${p.href}". ${BAD_LINK}`);
      if (f.marks && p.t !== 'text' && !f.marks.includes(p.t)) {
        add(path, 'bad_mark', `${label}: can use ${f.marks.map((x) => MARK_NAMES[x]).join(' and ')} only, not ${MARK_NAMES[p.t]}.`);
      }
    }
  }
  if (f.count) {
    const names = v.split(' ');
    if (names.length !== f.count || names.some((n) => !n)) add(path, 'bad_count', `${label}: must be exactly ${f.count} names, one space between each.`);
  }
}

const MARK_NAMES = { b: 'bold', hl: 'gold highlight', a: 'links', br: 'line breaks' };

// item: the list item the value is in, for a kind that reads another of its fields.
function checkField(v, f, path, add, item = null) {
  const label = f.label;
  switch (f.kind) {
    case 'text': case 'label': case 'rich':
      return checkText(v, f, path, add);
    case 'url':
      if (f.empty && v === '') return;
      if (f.https ? !(typeof v === 'string' && v.startsWith('https://') && validUrl(v, [])) : !validUrl(v, add.anchors)) {
        add(path, 'bad_link', f.https ? `${label}: must start https://.` : `${label}: must start https://, or be a section on the page or one of the site's own paths.`);
      }
      return;
    case 'target':
      if (!validTarget(v, add.anchors, !!f.signup)) add(path, 'bad_link', `${label}: must start https://, be a section on the page, one of the site's own paths, or window:contact, window:privacy or window:notes${f.signup ? ', or window:signup' : ''}.`);
      return;
    case 'social': {
      // a network the list does not know is that field's own error
      if (!item || !NETWORK_IDS.includes(item.network)) return;
      const p = socialProblem(item.network, v);
      if (p) add(path, p.code === 'empty' ? 'empty' : 'bad_link', `${label}: ${p.message}`);
      return;
    }
    case 'podcast': {
      // a place the list does not know is that field's own error
      if (!item || !SERVICE_IDS.includes(item.service)) return;
      const p = podcastProblem(v, item.service);
      if (p) add(path, p.code === 'empty' ? 'empty' : 'bad_link', `${label}: ${p.message}`);
      return;
    }
    case 'date':
      if (v !== null && !validDate(v)) add(path, 'bad_date', `${label}: must be a day, as 2027-01-15, or none.`);
      return;
    case 'month':
      if (v !== null && !isMonth(v)) add(path, 'bad_month', `${label}: must be a month, as 2027-01, or none.`);
      return;
    case 'media_list':
      if (!Array.isArray(v)) { add(path, 'not_list', `${label}: must be a list.`); return; }
      if (f.max && v.length > f.max) add(path, 'too_many', `${label}: can hold at most ${f.max}.`);
      v.forEach((id, i) => {
        if (typeof id !== 'string' || !UUID_RE.test(id)) add(ptr(path, i), 'bad_media', `${label}: item ${i + 1} must be a photo's id.`);
        else if (v.indexOf(id) !== i) add(ptr(path, i), 'duplicate_id', `${label}: has the same photo twice.`);
      });
      return;
    case 'number':
      if (typeof v !== 'number' || !Number.isInteger(v)) add(path, 'not_number', `${label}: must be a whole number.`);
      else if ((f.min != null && v < f.min) || (f.max != null && v > f.max)) add(path, 'out_of_range', `${label}: must be from ${f.min} to ${f.max}.`);
      return;
    case 'flag':
      if (typeof v !== 'boolean') add(path, 'not_flag', `${label}: must be true or false.`);
      return;
    case 'choice':
      if (!f.choices.includes(v)) add(path, 'bad_choice', `${label}: must be one of: ${f.choices.map((c) => (c === '' ? '(none)' : c)).join(', ')}.`);
      return;
    case 'id':
      if (typeof v !== 'string' || !ID_RE.test(v)) add(path, 'bad_id', `${label}: must be 1 to 40 letters, digits, dashes or underscores.`);
      return;
    case 'media':
      if (v !== null && (typeof v !== 'string' || !UUID_RE.test(v))) add(path, 'bad_media', `${label}: must be ${f.need === 'video' ? "a video's" : "a photo's"} id, or none.`);
      return;
    case 'list':
      return checkList(v, f, path, add);
    case 'group':
      if (exactKeys(v, Object.keys(f.fields), path, label, add)) {
        for (const [k, sub] of Object.entries(f.fields)) if (k in v) checkField(v[k], sub, ptr(path, k), add);
      }
      return;
    default:
      add(path, 'unknown_kind', `${label}: cannot be checked.`);
  }
}

function checkList(v, f, path, add) {
  const label = f.label;
  if (!Array.isArray(v)) { add(path, 'not_list', `${label}: must be a list.`); return; }
  if (f.max && v.length > f.max) add(path, 'too_many', `${label}: can hold at most ${f.max}.`);
  if (f.min && v.length < f.min) add(path, 'too_few', `${label}: needs at least ${f.min}.`);
  const keys = Object.keys(f.item), optional = keys.filter((k) => f.item[k].optional);
  const seen = new Set();
  v.forEach((item, i) => {
    const p = ptr(path, i);
    if (!exactKeys(item, keys, p, `${label}, item ${i + 1},`, add, optional)) return;
    for (const k of keys) if (k in item) checkField(item[k], f.item[k], ptr(p, k), add, item);
    // a list whose items have months (the sponsors): both or neither, in order; a month that is no month is its field's
    if (f.months && [item.from, item.to].every((m) => m === null || isMonth(m))) {
      const bad = monthsProblem(item.from, item.to);
      if (bad) add(ptr(p, bad.field), bad.code, `${f.item[bad.field].label}: ${bad.message}`);
    }
    if ('id' in item && typeof item.id === 'string') {
      if (seen.has(item.id)) add(ptr(p, 'id'), 'duplicate_id', `${label}: has "${item.id}" twice. Each id is used once.`);
      seen.add(item.id);
    }
  });
}

function checkSections(v, path, add) {
  if (!Array.isArray(v)) { add(path, 'not_list', 'The sections must be a list.'); return; }
  const types = new Set(), ids = new Set();
  let library = 0;
  if (v.length > SECTIONS_MAX) add(path, 'too_many', `The home page can have at most ${SECTIONS_MAX} sections.`);
  v.forEach((s, i) => {
    const p = ptr(path, i);
    const own = isObj(s) && SECTION_TYPES.includes(s.type);
    const lib = isObj(s) && Object.prototype.hasOwnProperty.call(LIBRARY, s.type);
    const name = own ? SECTION_NAMES[s.type] : lib ? `The ${LIBRARY[s.type].label} section` : `Section ${i + 1}`;
    if (!exactKeys(s, lib ? ['id', 'type', 'show', 'layout', 'content'] : ['id', 'type', 'show', 'layout'], p, name, add)) return;
    if (own) {
      if (types.has(s.type)) add(ptr(p, 'type'), 'duplicate_type', `${name} appears twice.`);
      types.add(s.type);
      if (s.id !== s.type) add(ptr(p, 'id'), 'bad_id', `${name}'s id must be "${s.type}".`);
    } else if (lib) {
      library += 1;
      if (typeof s.id !== 'string' || !LIBRARY_ID_RE.test(s.id)) add(ptr(p, 'id'), 'bad_id', `${name}'s id must be 2 to 32 lower-case letters, digits or dashes, starting with a letter.`);
      else if (RESERVED_IDS.includes(s.id)) add(ptr(p, 'id'), 'reserved_id', `${name} cannot have the id "${s.id}": the page already uses it.`);
    } else {
      add(ptr(p, 'type'), 'unknown_type', `There is no section type "${s.type}".`);
    }
    if (typeof s.id === 'string') {
      if (ids.has(s.id)) add(ptr(p, 'id'), 'duplicate_id', `Two sections have the id "${s.id}".`);
      ids.add(s.id);
    }
    if (!SHOW.includes(s.show)) add(ptr(p, 'show'), 'bad_show', `${name}: show must be one of: ${SHOW.join(', ')}.`);
    if (own || lib) {
      const layouts = LAYOUTS[s.type].map((l) => l.id);
      if (!layouts.includes(s.layout)) add(ptr(p, 'layout'), 'bad_layout', `${name}: the layout must be one of: ${layouts.join(', ')}.`);
    }
    if (lib && 'content' in s) checkField(s.content, { kind: 'group', label: name, fields: LIBRARY[s.type].fields }, ptr(p, 'content'), add);
    if (i === 0 && s.type !== 'hero') add(ptr(p, 'type'), 'hero_first', 'The top always comes first: it carries the next date and Register.');
    if (s.type === 'hero' && s.show !== 'all') add(ptr(p, 'show'), 'hero_shown', 'The top always shows, on phones and computers.');
  });
  if (library > LIBRARY_MAX) add(path, 'too_many_library', `The home page can have at most ${LIBRARY_MAX} added sections.`);
  for (const t of SECTION_TYPES) if (!types.has(t)) add(path, 'missing_section', `${SECTION_NAMES[t]} cannot be deleted. Hide it instead.`);
}

// The banner's own rules beyond its fields: words while it is on, and an end that is not before its start.
function checkBanner(b, path, add) {
  if (!isObj(b)) return;
  if (b.on === true && typeof b.words === 'string' && !b.words.trim()) add(ptr(path, 'words'), 'empty', 'The announcement banner: needs words while it is on.');
  if (validDate(b.starts) && validDate(b.ends) && b.ends < b.starts) add(ptr(path, 'ends'), 'ends_before_starts', 'The announcement banner: cannot end before it starts.');
}

// ---------------------------------------------------------------- the forms' questions (schema 4)

const Q = QUESTION_LIMITS;
const OPTION_TYPES = ['choice', 'choices'];
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Which fields a question may have, by its type and form. help, min, max, from and to may be left out.
export function questionKeys(form, q) {
  const keys = ['id', 'label', 'help', 'type', 'required'];
  if (OPTION_TYPES.includes(q && q.type)) keys.push('options');
  if (q && q.type === 'number') keys.push('min', 'max');
  if (q && q.type === 'date') keys.push('from', 'to');
  if (form === 'signup') {
    keys.push('ask', 'events');
    if (q && q.ask === 'person') keys.push('people');
  }
  return keys;
}
const OPTIONAL_KEYS = ['help', 'min', 'max', 'from', 'to'];
const RANGE_KEYS = ['min', 'max', 'from', 'to'];
const SCOPE_KEYS = ['ask', 'people', 'events'];

function checkQuestion(form, q, path, add) {
  const name = FORM_NAMES[form];
  if (!isObj(q)) { add(path, 'not_object', `${name}: each question must be a set of named fields.`); return; }
  const n = typeof q.label === 'string' && q.label.trim() ? `"${q.label.slice(0, 40)}"` : 'a question';
  const label = `${name}, ${n}`;
  const allowed = questionKeys(form, q);
  for (const k of Object.keys(q)) {
    if (allowed.includes(k)) continue;
    if (RANGE_KEYS.includes(k)) add(ptr(path, k), 'bad_range', `${label}: only a ${k === 'min' || k === 'max' ? 'number' : 'date'} question has ${k === 'min' ? 'a least' : k === 'max' ? 'a most' : k === 'from' ? 'an earliest day' : 'a latest day'}.`);
    else if (k === 'options') add(ptr(path, k), 'bad_options', `${label}: only a question with choices has options.`);
    else if (SCOPE_KEYS.includes(k)) add(ptr(path, k), 'bad_scope', k === 'people' && form === 'signup'
      ? `${label}: only a question asked for each person says who it is for.`
      : `${label}: only a sign-up question says ${k === 'ask' ? 'how often it is asked' : k === 'people' ? 'who it is for' : 'which events ask it'}.`);
    else add(ptr(path, k), 'unknown_key', `${label}: has no field called "${k}".`);
  }
  for (const k of allowed) if (!has(q, k) && !OPTIONAL_KEYS.includes(k)) add(ptr(path, k), 'missing_key', `${label}: is missing "${k}".`);
  if (has(q, 'id') && (typeof q.id !== 'string' || !QUESTION_ID_RE.test(q.id))) {
    add(ptr(path, 'id'), 'bad_question_id', `${label}: its id must be 2 to 32 lower-case letters, digits or dashes, starting with a letter.`);
  }
  if (has(q, 'label')) checkText(q.label, { kind: 'text', label: `${name}, a question`, max: Q.label }, ptr(path, 'label'), add);
  if (has(q, 'help')) checkText(q.help, { kind: 'rich', label: `${label}, its help`, max: Q.help, empty: true, marks: ['b', 'a'] }, ptr(path, 'help'), add);
  if (has(q, 'type') && !QUESTION_TYPES.includes(q.type)) add(ptr(path, 'type'), 'bad_question_type', `${label}: the type must be one of: ${QUESTION_TYPES.join(', ')}.`);
  if (has(q, 'required') && typeof q.required !== 'boolean') add(ptr(path, 'required'), 'not_flag', `${label}: required must be true or false.`);
  if (allowed.includes('options') && has(q, 'options')) checkOptions(q.options, label, ptr(path, 'options'), add);
  if (q.type === 'number') {
    for (const k of ['min', 'max']) {
      const v = q[k];
      if (has(q, k) && v !== null && !(isInt(v) && v >= Q.number_min && v <= Q.number_max)) {
        add(ptr(path, k), 'bad_range', `${label}: ${k === 'min' ? 'the least' : 'the most'} must be a whole number from ${Q.number_min} to ${Q.number_max}, or none.`);
      }
    }
    if (isInt(q.min) && isInt(q.max) && q.min > q.max) add(ptr(path, 'max'), 'bad_range', `${label}: the most cannot be less than the least.`);
  }
  if (q.type === 'date') {
    for (const k of ['from', 'to']) {
      if (has(q, k) && q[k] !== null && !validDate(q[k])) add(ptr(path, k), 'bad_range', `${label}: ${k === 'from' ? 'the earliest' : 'the latest'} day must be a day, as 2027-01-15, or none.`);
    }
    if (validDate(q.from) && validDate(q.to) && q.from > q.to) add(ptr(path, 'to'), 'bad_range', `${label}: the latest day cannot be before the earliest.`);
  }
  if (form === 'signup') {
    if (has(q, 'ask') && !ASK.includes(q.ask)) add(ptr(path, 'ask'), 'bad_scope', `${label}: it is asked once per sign-up (signup) or for each person (person).`);
    if (q.ask === 'person' && has(q, 'people') && !PEOPLE.includes(q.people)) add(ptr(path, 'people'), 'bad_scope', `${label}: it is for everyone, adults or youth.`);
    if (has(q, 'events')) {
      const ev = q.events;
      if (!Array.isArray(ev)) add(ptr(path, 'events'), 'bad_scope', `${label}: the events must be a list (empty for every event).`);
      else {
        if (ev.length > Q.events_max) add(ptr(path, 'events'), 'bad_scope', `${label}: can name at most ${Q.events_max} events.`);
        ev.forEach((slug, i) => {
          if (typeof slug !== 'string' || !EVENT_SLUG_RE.test(slug)) add(ptr(ptr(path, 'events'), i), 'bad_scope', `${label}: event ${i + 1} must be an event's short name, such as dec19.`);
          else if (ev.indexOf(slug) !== i) add(ptr(ptr(path, 'events'), i), 'bad_scope', `${label}: names the event "${slug}" twice.`);
        });
      }
    }
  }
}

function checkOptions(v, label, path, add) {
  if (!Array.isArray(v) || v.length < Q.options_min || v.length > Q.options_max) {
    add(path, 'bad_options', `${label}: needs ${Q.options_min} to ${Q.options_max} options.`);
    if (!Array.isArray(v)) return;
  }
  const seen = new Set();
  v.forEach((o, i) => {
    const p = ptr(path, i);
    if (!isObj(o)) { add(p, 'bad_options', `${label}: option ${i + 1} must have an id and a label.`); return; }
    for (const k of Object.keys(o)) if (k !== 'id' && k !== 'label') add(ptr(p, k), 'unknown_key', `${label}, option ${i + 1}: has no field called "${k}".`);
    if (typeof o.id !== 'string' || !QUESTION_ID_RE.test(o.id)) add(ptr(p, 'id'), 'bad_options', `${label}, option ${i + 1}: its id must be 2 to 32 lower-case letters, digits or dashes, starting with a letter.`);
    else if (seen.has(o.id)) add(ptr(p, 'id'), 'duplicate_option', `${label}: has the option "${o.id}" twice. Each option's id is used once.`);
    else seen.add(o.id);
    if (!('label' in o)) add(ptr(p, 'label'), 'missing_key', `${label}, option ${i + 1}: is missing "label".`);
    else checkText(o.label, { kind: 'text', label: `${label}, option ${i + 1}`, max: Q.option }, ptr(p, 'label'), add);
  });
}

function checkForms(v, path, add) {
  if (!exactKeys(v, FORMS, path, 'The forms', add)) return;
  for (const form of FORMS) {
    if (!(form in v)) continue;
    const fp = ptr(path, form);
    if (!exactKeys(v[form], ['questions'], fp, FORM_NAMES[form], add)) continue;
    const qs = v[form].questions;
    const qp = ptr(fp, 'questions');
    if (!Array.isArray(qs)) { add(qp, 'not_list', `${FORM_NAMES[form]}: the questions must be a list.`); continue; }
    if (qs.length > QUESTIONS_MAX) add(qp, 'too_many_questions', `${FORM_NAMES[form]}: can ask at most ${QUESTIONS_MAX} questions.`);
    const ids = new Set();
    qs.forEach((q, i) => {
      checkQuestion(form, q, ptr(qp, i), add);
      if (isObj(q) && typeof q.id === 'string') {
        if (ids.has(q.id)) add(ptr(ptr(qp, i), 'id'), 'duplicate_question', `${FORM_NAMES[form]}: two questions have the id "${q.id}".`);
        ids.add(q.id);
      }
    });
  }
}

function checkWords(v, path, add) {
  if (!isObj(v)) { add(path, 'not_object', 'The words must be a set of named texts.'); return; }
  for (const k of Object.keys(v)) if (!Object.prototype.hasOwnProperty.call(WORDS, k)) add(ptr(path, k), 'unknown_key', `There is no word "${k}".`);
  for (const [k, f] of Object.entries(WORDS)) {
    if (!(k in v)) add(ptr(path, k), 'missing_key', `The word "${k}" (${f.label}) is missing.`);
    else checkText(v[k], f, ptr(path, k), add);
  }
}

// The document's size as Postgres measures it: octet_length(doc::text), the check on site_versions.doc. jsonb's text
// form is JSON with a space after every ':' and ',', so the limit means the same here and in the database.
export function docBytes(doc) {
  const enc = new TextEncoder();
  let n = 0;
  const seen = new Set();
  function walk(v) {
    if (v === null || typeof v === 'boolean' || typeof v === 'number') { n += String(JSON.stringify(v) ?? 'null').length; return; }
    if (typeof v === 'string') { n += enc.encode(JSON.stringify(v)).length; return; }
    if (typeof v !== 'object' || seen.has(v)) throw new Error('not_json');
    seen.add(v);
    if (Array.isArray(v)) {
      n += 2 + Math.max(0, v.length - 1) * 2; // [ ] and ", "
      v.forEach(walk);
    } else {
      const keys = Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== 'function');
      n += 2 + Math.max(0, keys.length - 1) * 2 + keys.length * 2; // { }, ", " and ": "
      for (const k of keys) { n += enc.encode(JSON.stringify(k)).length; walk(v[k]); }
    }
    seen.delete(v);
  }
  try {
    walk(doc);
    return n;
  } catch (e) {
    return Infinity;
  }
}

export function validate(doc) {
  const { errors, add } = makeCollector(anchorsOf(doc));
  if (!isObj(doc)) { add('', 'not_object', 'The document must be a set of named parts.'); return { ok: false, errors }; }
  const bytes = docBytes(doc);
  if (bytes > MAX_DOC_BYTES) {
    add('', 'too_large', `The document is ${Math.ceil(bytes / 1024)} KB. It can be at most ${MAX_DOC_BYTES / 1024} KB.`);
    return { ok: false, errors };
  }
  exactKeys(doc, TOP, '', 'The document', add);
  if ('schema' in doc && doc.schema !== SCHEMA) add('/schema', 'bad_schema', `The document's schema must be ${SCHEMA}.`);
  if ('theme' in doc && exactKeys(doc.theme, THEME_KEYS, '/theme', 'The look', add)) {
    if ('id' in doc.theme && !THEMES.includes(doc.theme.id)) add('/theme/id', 'bad_theme', `The colours must be one of: ${THEMES.join(', ')}.`);
    for (const w of SWITCHES) {
      if (w.id in doc.theme && typeof doc.theme[w.id] !== 'boolean') add(ptr('/theme', w.id), 'bad_switch', `${w.label} must be on or off.`);
    }
  }
  if ('meta' in doc && exactKeys(doc.meta, ['pages', 'share_image', 'robots'], '/meta', 'The page details', add)) {
    const m = doc.meta;
    if ('pages' in m && exactKeys(m.pages, PAGES, '/meta/pages', 'The pages', add)) {
      for (const p of PAGES) if (p in m.pages) checkField(m.pages[p], { kind: 'group', ...META.pages[p] }, ptr('/meta/pages', p), add);
    }
    if ('share_image' in m) checkField(m.share_image, META.share_image, '/meta/share_image', add);
    if ('robots' in m) checkField(m.robots, META.robots, '/meta/robots', add);
  }
  if ('nav' in doc && exactKeys(doc.nav, Object.keys(NAV), '/nav', 'The header', add)) {
    for (const [k, f] of Object.entries(NAV)) if (k in doc.nav) checkField(doc.nav[k], f, ptr('/nav', k), add);
    checkBanner(doc.nav.banner, '/nav/banner', add);
  }
  if ('sections' in doc) checkSections(doc.sections, '/sections', add);
  if ('words' in doc) checkWords(doc.words, '/words', add);
  if ('lists' in doc && exactKeys(doc.lists, Object.keys(LISTS), '/lists', 'The lists', add)) {
    for (const [k, f] of Object.entries(LISTS)) if (k in doc.lists) checkField(doc.lists[k], f, ptr('/lists', k), add);
  }
  if ('footer' in doc && exactKeys(doc.footer, Object.keys(FOOTER), '/footer', 'The footer', add)) {
    for (const [k, f] of Object.entries(FOOTER)) if (k in doc.footer) checkField(doc.footer[k], f, ptr('/footer', k), add);
  }
  if ('forms' in doc) checkForms(doc.forms, '/forms', add);
  return { ok: errors.length === 0, errors };
}

// How many keys differ between two documents, for the audit log: each word, each list, each page detail, the
// header, the footer, the sections, the theme and the forms count once. Never the words themselves.
export function countChanges(before, after) {
  const a = isObj(before) ? before : {}, b = isObj(after) ? after : {};
  const same = (x, y) => JSON.stringify(x === undefined ? null : x) === JSON.stringify(y === undefined ? null : y);
  let n = 0;
  const wa = isObj(a.words) ? a.words : {}, wb = isObj(b.words) ? b.words : {};
  for (const k of new Set([...Object.keys(wa), ...Object.keys(wb)])) if (!same(wa[k], wb[k])) n += 1;
  const la = isObj(a.lists) ? a.lists : {}, lb = isObj(b.lists) ? b.lists : {};
  for (const k of new Set([...Object.keys(la), ...Object.keys(lb)])) if (!same(la[k], lb[k])) n += 1;
  const ma = isObj(a.meta) ? a.meta : {}, mb = isObj(b.meta) ? b.meta : {};
  const pa = isObj(ma.pages) ? ma.pages : {}, pb = isObj(mb.pages) ? mb.pages : {};
  for (const p of new Set([...Object.keys(pa), ...Object.keys(pb)])) {
    const x = isObj(pa[p]) ? pa[p] : {}, y = isObj(pb[p]) ? pb[p] : {};
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (!same(x[k], y[k])) n += 1;
  }
  for (const k of ['share_image', 'robots']) if (!same(ma[k], mb[k])) n += 1;
  for (const k of ['theme', 'schema', 'nav', 'footer', 'sections', 'forms']) if (!same(a[k], b[k])) n += 1;
  return n;
}
