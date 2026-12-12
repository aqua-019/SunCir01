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
export function siteData(doc, page) {
  const words = {}, lists = {};
  const all = doc.words || {};
  for (const k of browserWords(page)) if (Object.prototype.hasOwnProperty.call(all, k)) words[k] = all[k];
  for (const k of browserLists(page)) if (doc.lists && Object.prototype.hasOwnProperty.call(doc.lists, k)) lists[k] = doc.lists[k];
  return JSON.stringify({ words, lists }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function fillTemplate(tpl, doc, page, slots, values) {
  return tpl.replace(TAG, (m, kind, name) => {
    if (kind === 't') { const sv = serverVars(doc, name); return text(word(doc, name), sv.vars, sv.html); }
    if (kind === 'a') return attrWord(doc, name);
    if (kind === 'r') { const sv = serverVars(doc, name); return rich(word(doc, name), sv.vars, sv.html); }
    if (kind === 'v') return escText(values[name] == null ? '' : values[name]);
    if (!Object.prototype.hasOwnProperty.call(slots, name)) throw new Error('template_slot_unknown');
    return typeof slots[name] === 'function' ? slots[name]() : slots[name];
  });
}

// The page as HTML. page is 'home', 'gallery' or 'pay'. shareImage is the share picture's address when the document
// names a photo that is on the site (public_site() resolves it), or null.
export function render(doc, page, { templates, shareImage = null } = {}) {
  if (!PAGES.includes(page)) throw new Error('page_unknown');
  const meta = doc.meta || {};
  const pm = (meta.pages && meta.pages[page]) || {};
  const nav = doc.nav || {};
  const values = {
    title: pm.title || '',
    register: nav.register || '',
    prize: dollars(doc.lists && doc.lists.prize && doc.lists.prize.amount),
  };
  const slots = {};
  slots.robots = page === 'home' && meta.robots ? '<meta name="robots" content="' + escAttr(meta.robots) + '">\n' : '';
  slots.description = pm.description ? '<meta name="description" content="' + escAttr(pm.description) + '">\n' : '';
  slots.share = shareImage && /^https:\/\/[^\s"'<>`\\]+$|^\/[^\s"'<>`\\]*$/.test(shareImage)
    ? '<meta property="og:image" content="' + escAttr(shareImage) + '">\n' : '';
  slots.site_data = '<script type="application/json" id="sc-site">' + siteData(doc, page) + '</script>\n'
    + '<script src="' + (page === 'home' ? 'site.js' : '/site.js') + '"></script>\n';
  slots.nav = () => (nav.links || []).map(link).join('');
  slots.header = () => fillTemplate(templates.header, doc, page, slots, values).replace(/\n$/, '');
  slots.footer_columns = () => ((doc.footer && doc.footer.columns) || [])
    .map((c) => '   <div><h3>' + escText(c.title) + '</h3>' + (c.links || []).map(link).join('') + '</div>').join('\n');
  slots.footer = () => fillTemplate(templates.footer, doc, page, slots, values);
  slots.sections = () => (doc.sections || [])
    .filter((s) => s && s.visible && SECTION_TYPES.includes(s.type) && templates.sections[s.type])
    .map((s) => fillTemplate(templates.sections[s.type], doc, page, slots, values).replace(/\n$/, ''))
    .join('\n\n');
  return fillTemplate(templates[page], doc, page, slots, values);
}

// Every tag in a template, for the key test: [{ kind, name }].
export function templateTags(tpl) {
  const out = [];
  String(tpl).replace(TAG, (m, kind, name) => { out.push({ kind, name }); return m; });
  return out;
}
