// Draws a page from a site document. Pure: (document, page, { templates, shareImage }) -> HTML. api/page.js loads
// the templates (lib/site/templates.js) and passes them in; the tests pass the same ones.
//
// The templates (site/templates/) are 0.2's HTML with every word replaced by a tag:
//   {{t key}}   the word as text, escaped for an element's content
//   {{a key}}   the word as an attribute value (alt, aria-label), escaped for a double-quoted attribute
//   {{r key}}   a rich word: **bold**, ==gold==, [links](#board) and line breaks, the rest escaped (rich.js)
//   {{v name}}  a value the document gives outside words (a page title, the Register button, the prize), escaped
//   {{x slot}}  HTML this file builds itself from the document: the head's meta lines, the header, the nav, the
//               sections, the footer and the #sc-site data block
// A word with placeholders gets the same values 0.2 showed before the page's script ran (SERVER_VARS below).
//
// Every page carries <meta name="sc-version" content="N">, the version drawn (0 for the default document), so the
// Editor can tell when a publish has reached the CDN. In preview mode (api/page.js with ?preview=<token>, see
// lib/site/preview.js) the head also says noindex and no-referrer; a shared link gets a thin banner; and in the
// Editor's own frame each element holding a word is marked (markTemplate below) so a tap there opens its field.

import { escText, escAttr, safeHref, text, rich, pick } from './rich.js';
import { PAGES, SECTION_TYPES, browserWords, browserLists } from './spec.js';

const TAG = /\{\{([taxrv]) ([a-z0-9_.]+)\}\}/g;

// The word for a key. A key the document does not have shows as the key itself, as site.js does in the browser; the
// key test and the validator make sure that never happens with a saved document.
function word(doc, key) {
  const w = pick(doc.words || {}, key);
  return w === undefined ? key : w;
}

function dollars(n) {
  return '$' + Number(n || 0).toLocaleString('en-US');
}

// What the page shows in a word's placeholders before its script runs: 0.2's starting values, which the page's
// script replaces with the live ones. html values are built here and already escaped.
function serverVars(doc, key) {
  const w = (k) => escText(word(doc, k));
  const lists = doc.lists || {};
  switch (key) {
    case 'board.kicker':
      return { html: { event: '<span data-sc-bind="restitle">' + w('initial.event') + '</span>', date: '<span data-sc-bind="resevent">' + w('initial.event_date') + '</span>' } };
    case 'lanes.win.text':
      return { html: { prize: '<span data-sc-bind="prize">' + escText(dollars(lists.prize && lists.prize.amount)) + '</span>' } };
    case 'reel.player.button':
      return { html: { label: '<span data-sound-label>' + w('reel.player.play') + '</span>' } };
    case 'faq.ask':
      return { html: { button: '<button type="button" class="lnk in" data-sc-open="contact">' + w('faq.ask.button') + '</button>' } };
    case 'events.schedule.title':
      return { vars: { date: word(doc, 'initial.date') } };
    case 'events.side.spots':
    case 'events.side.so_far':
      return { vars: { date: word(doc, 'initial.md') } };
    case 'events.side.spots_left':
      return { vars: { left: '00', cap: '00' } };
    case 'book.lede':
      return { vars: { minutes: lists.circuit ? lists.circuit.minutes : '' } };
    default:
      return {};
  }
}

// An attribute's value: placeholders filled as plain text, then escaped once.
function attrWord(doc, key) {
  const v = serverVars(doc, key).vars || {};
  return escAttr(word(doc, key).replace(/\{([a-z][a-z0-9_]*)\}/g, (m, k) => (v[k] != null ? String(v[k]) : m)));
}

function href(target) {
  return safeHref(target) ? escAttr(target) : '#';
}

// A link in the nav or the footer: a link, or for window:<name> a button that opens that window.
function link(item) {
  const label = escText(item.label);
  const m = /^window:([a-z]+)$/.exec(String(item.target || ''));
  if (m) return '<button type="button" data-sc-open="' + escAttr(m[1]) + '">' + label + '</button>';
  return '<a href="' + href(item.target) + '">' + label + '</a>';
}

// The words and lists a page's browser code reads, as one JSON block. < is written <, so no word can close the
// script element; the JSON parser reads it back as <.
// In the Editor's frame the block also says preview: true, which lets site.js take the Editor's live changes.
export function siteData(doc, page, frame = false) {
  const words = {}, lists = {};
  const all = doc.words || {};
  for (const k of browserWords(page)) if (Object.prototype.hasOwnProperty.call(all, k)) words[k] = all[k];
  for (const k of browserLists(page)) if (doc.lists && Object.prototype.hasOwnProperty.call(doc.lists, k)) lists[k] = doc.lists[k];
  return JSON.stringify(frame ? { words, lists, preview: true } : { words, lists }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

// ---------------------------------------------------------------- the Editor's marks
// In the Editor's frame only, each element that holds words gets data-sc-key="<key> <key>", with data-sc-whole when
// the word is all the element holds (so the frame may redraw it as it is typed), and data-sc-attr="alt=<key>" for
// words in attributes. Values outside the words are marked by where they live in the document: the Register button
// /nav/register, the prize /lists/prize, the header's links /nav/links, the footer's columns /footer/columns. Each
// home section's first element gets data-sc-section="<type>". Attributes only: the layout does not change.
//
// The templates are 0.2's own markup, so a small scanner is enough: it keeps a stack of open elements, skips the head,
// scripts and styles, and notes where each opening tag ends. The result is kept per template.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const V_KEYS = { register: '/nav/register', prize: '/lists/prize' };
const X_KEYS = { nav: '/nav/links', footer_columns: '/footer/columns' };
const TOKEN = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|\{\{([taxrv]) ([a-z0-9_.]+)\}\}/g;
const ATTR_TAG = /([a-zA-Z-]+)="\{\{a ([a-z0-9_.]+)\}\}"/g;
const marked = new Map();

export function markTemplate(tpl, section = null) {
  const cacheKey = (section || '') + '\u0000' + tpl;
  if (marked.has(cacheKey)) return marked.get(cacheKey);
  const inserts = [];
  const stack = [];
  let inHead = false, firstElement = true, last = 0;
  const top = () => stack[stack.length - 1];
  const finish = (f) => {
    let a = '';
    if (f.keys.length) a += ' data-sc-key="' + f.keys.join(' ') + '"' + (f.parts === 1 && f.sole ? ' data-sc-whole' : '');
    if (f.attrs.length) a += ' data-sc-attr="' + f.attrs.join(' ') + '"';
    if (f.section) a += ' data-sc-section="' + f.section + '"';
    if (a) inserts.push([f.at, a]);
  };
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(tpl); m; m = TOKEN.exec(tpl)) {
    const between = tpl.slice(last, m.index);
    last = TOKEN.lastIndex;
    const f = top();
    if (f && !inHead && /\S/.test(between)) { f.parts += 1; f.sole = null; }
    if (m[0].startsWith('<!--')) continue;
    if (m[2]) {
      const name = m[2].toLowerCase(), closing = m[1] === '/';
      if (name === 'head') { inHead = !closing; continue; }
      if (inHead) continue;
      if (closing) {
        const at = stack.map((x) => x.name).lastIndexOf(name);
        if (at >= 0) while (stack.length > at) finish(stack.pop());
        continue;
      }
      if (f) { f.parts += 1; f.sole = null; }
      const attrs = [];
      ATTR_TAG.lastIndex = 0;
      for (let a = ATTR_TAG.exec(m[3]); a; a = ATTR_TAG.exec(m[3])) attrs.push(a[1].toLowerCase() + '=' + a[2]);
      const selfClosing = /\/\s*$/.test(m[3]);
      const frame = {
        name, keys: [], attrs, parts: 0, sole: null,
        at: m.index + m[0].length - (selfClosing ? m[3].length - m[3].replace(/\s*\/\s*$/, '').length + 1 : 1),
        section: section && firstElement ? section : null,
      };
      firstElement = false;
      if (VOID.has(name) || selfClosing) { finish(frame); continue; }
      if (RAW.has(name)) {
        finish(frame);
        const end = tpl.toLowerCase().indexOf('</' + name, TOKEN.lastIndex);
        TOKEN.lastIndex = last = end < 0 ? tpl.length : end;
        continue;
      }
      stack.push(frame);
      continue;
    }
    if (!f || inHead) continue;
    const kind = m[4], name = m[5];
    f.parts += 1;
    if (kind === 't' || kind === 'r') { f.keys.push(name); f.sole = f.parts === 1 ? name : null; }
    else if (kind === 'v' && V_KEYS[name]) f.keys.push(V_KEYS[name]);
    else if (kind === 'x' && X_KEYS[name]) f.keys.push(X_KEYS[name]);
  }
  while (stack.length) { const f = stack.pop(); f.parts = 0; finish(f); }
  inserts.sort((a, b) => b[0] - a[0]);
  let out = tpl;
  for (const [at, text] of inserts) out = out.slice(0, at) + text + out.slice(at);
  marked.set(cacheKey, out);
  return out;
}

function fillTemplate(tpl, doc, page, slots, values, marks, section) {
  if (marks) tpl = markTemplate(tpl, section);
  return tpl.replace(TAG, (m, kind, name) => {
    if (kind === 't') { const sv = serverVars(doc, name); return text(word(doc, name), sv.vars, sv.html); }
    if (kind === 'a') return attrWord(doc, name);
    if (kind === 'r') { const sv = serverVars(doc, name); return rich(word(doc, name), sv.vars, sv.html); }
    if (kind === 'v') return escText(values[name] == null ? '' : values[name]);
    if (!Object.prototype.hasOwnProperty.call(slots, name)) throw new Error('template_slot_unknown');
    return typeof slots[name] === 'function' ? slots[name]() : slots[name];
  });
}

function versionNumber(v) {
  return Number.isInteger(v) && v >= 0 ? v : 0;
}

// The thin line a shared preview link carries at the top of the page.
function bannerHtml(text) {
  return '<div class="sc-preview-bar" role="note">' + escText(text) + '</div>\n';
}

// The page as HTML. page is 'home', 'gallery' or 'pay'. shareImage is the share picture's address when the document
// names a photo that is on the site (public_site() resolves it), or null. version is the version's number (0 for the
// default document). preview, only for api/page.js's preview mode: { frame } for the Editor's frame (marks, and
// preview: true in the words block), or { banner } with the banner's words for a shared link.
export function render(doc, page, { templates, shareImage = null, version = 0, preview = null } = {}) {
  if (!PAGES.includes(page)) throw new Error('page_unknown');
  const meta = doc.meta || {};
  const pm = (meta.pages && meta.pages[page]) || {};
  const nav = doc.nav || {};
  const values = {
    title: pm.title || '',
    register: nav.register || '',
    prize: dollars(doc.lists && doc.lists.prize && doc.lists.prize.amount),
  };
  const frame = !!(preview && preview.frame);
  const slots = {};
  const robots = preview ? 'noindex, nofollow' : meta.robots;
  slots.robots = page === 'home' && robots ? '<meta name="robots" content="' + escAttr(robots) + '">\n' : '';
  // The version line goes with the description, so no template changes for it. pay.html already says noindex and
  // no-referrer itself; home's robots line is the slot above.
  slots.description = '<meta name="sc-version" content="' + versionNumber(version) + '">\n'
    + (preview && page !== 'pay' ? '<meta name="referrer" content="no-referrer">\n' : '')
    + (preview && page === 'gallery' ? '<meta name="robots" content="noindex, nofollow">\n' : '')
    + (pm.description ? '<meta name="description" content="' + escAttr(pm.description) + '">\n' : '');
  slots.share = shareImage && /^https:\/\/[^\s"'<>`\\]+$|^\/[^\s"'<>`\\]*$/.test(shareImage)
    ? '<meta property="og:image" content="' + escAttr(shareImage) + '">\n' : '';
  slots.site_data = '<script type="application/json" id="sc-site">' + siteData(doc, page, frame) + '</script>\n'
    + '<script src="' + (page === 'home' ? 'site.js' : '/site.js') + '"></script>\n';
  slots.nav = () => (nav.links || []).map(link).join('');
  slots.header = () => fillTemplate(templates.header, doc, page, slots, values, frame).replace(/\n$/, '');
  slots.footer_columns = () => ((doc.footer && doc.footer.columns) || [])
    .map((c) => '   <div><h3>' + escText(c.title) + '</h3>' + (c.links || []).map(link).join('') + '</div>').join('\n');
  slots.footer = () => fillTemplate(templates.footer, doc, page, slots, values, frame);
  slots.sections = () => (doc.sections || [])
    .filter((s) => s && s.visible && SECTION_TYPES.includes(s.type) && templates.sections[s.type])
    .map((s) => fillTemplate(templates.sections[s.type], doc, page, slots, values, frame, s.type).replace(/\n$/, ''))
    .join('\n\n');
  const html = fillTemplate(templates[page], doc, page, slots, values, frame);
  if (!preview || !preview.banner) return html;
  return html.replace(/<body[^>]*>\n?/, (b) => b.replace(/\n?$/, '\n') + bannerHtml(preview.banner));
}

// Every tag in a template, for the key test: [{ kind, name }].
export function templateTags(tpl) {
  const out = [];
  String(tpl).replace(TAG, (m, kind, name) => { out.push({ kind, name }); return m; });
  return out;
}
