// The site document's validator, built from the spec. Pure.
//
// validate(doc) answers { ok, errors }: every problem, each { path, code, message }, path a JSON Pointer into the
// document ("/words/hero.kicker", "/lists/faq/0/items/2/a"). It refuses an unknown or missing key, text over its
// limit or with a line break where none is allowed, a placeholder the word may not use, markup that is not closed,
// a link that is not https://, a #section on the page or one of the site's own paths, a list item missing a field,
// a duplicate list id, and a document over 256 KB.
//
// Schema 3 (step 14) makes the theme { id, motion, water, sound }: a known theme and three switches, each on or off.
//
// Schema 2 (step 13) adds the sections' rules: the hero first and shown everywhere; each 0.2 type once, with its type
// as its id; at most 20 library sections and 30 in all, each with an id made when it was added (never one of
// RESERVED_IDS) and content that matches its type; a layout from its type's list; and the banner's days. A #<id> link
// may point to one of the 0.2 anchors or to a library section in the same document (hidden or not), never to a
// section the document does not have.

import { parse, placeholders } from './rich.js';
import {
  SCHEMA, THEMES, THEME_KEYS, SWITCHES, PAGES, MAX_DOC_BYTES, SECTION_TYPES, SECTION_ANCHORS, SITE_PATHS, WINDOWS, META, NAV, FOOTER,
  LISTS, WORDS, SHOW, LAYOUTS, LIBRARY, LIBRARY_MAX, SECTIONS_MAX, LIBRARY_ID_RE, RESERVED_IDS, SECTION_NAMES,
} from './spec.js';

const MAX_ERRORS = 200;
const TOP = ['schema', 'theme', 'meta', 'nav', 'sections', 'words', 'lists', 'footer'];
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Control characters other than the line break, and the Unicode line and paragraph separators.
const BAD_CHAR = /[\u0000-\u0009\u000B-\u001F\u007F\u2028\u2029]/;

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function ptr(base, key) { return base + '/' + String(key).replace(/~/g, '~0').replace(/\//g, '~1'); }
function chars(s) { return Array.from(s).length; }

// A link: https://..., a #section on the home page, or one of the site's own paths. anchors: the #sections the
// document has (the 0.2 anchors and its library sections' ids); without it, the 0.2 anchors only.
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

function checkField(v, f, path, add) {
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
    case 'date':
      if (v !== null && !validDate(v)) add(path, 'bad_date', `${label}: must be a day, as 2027-01-15, or none.`);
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
    for (const k of keys) if (k in item) checkField(item[k], f.item[k], ptr(p, k), add);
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
    if ('id' in doc.theme && !THEMES.includes(doc.theme.id)) add('/theme/id', 'bad_theme', `The theme must be one of: ${THEMES.join(', ')}.`);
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
  return { ok: errors.length === 0, errors };
}

// How many keys differ between two documents, for the audit log: each word, each list, each page detail, the
// header, the footer, the sections and the theme count once. Never the words themselves.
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
  for (const k of ['theme', 'schema', 'nav', 'footer', 'sections']) if (!same(a[k], b[k])) n += 1;
  return n;
}
