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
//
// Schema 2 (step 13): each section is drawn where its show says (sc-phone or sc-computer on its root, CSS in
// public/sections.css; 'none' is not drawn), with its layout as the class l-<layout> when it is not its type's first,
// and links to a section that is not shown everywhere are left out or carry the same class (hideLinks in rich.js).
// Library sections are drawn from site/templates/sections/<type>.html, where {{t c.<field>}}, {{r c.<field>}} and
// {{a c.<field>}} are the section's own content and {{x <slot>}} its photos, video, logos and numbers, from media: the
// ready, shown media rows the document names (api/page.js reads them). The announcement banner goes first in the
// header of the home page and the gallery. sections.css is linked only when the document needs it, so the default
// document draws exactly as before, byte for byte.
//
// Schema 3 (step 14): the theme; from schema 6 (step 28) one of the four colour sets. A set other than Dusk links its
// stylesheet (public/themes/<id>.css) last in <head> on all three pages, and the theme-color meta is the set's ground (the
// home page's: the evening's first stop, step 46).
// The switches: Motion off writes data-motion="off" on <html> (ui.css and the scripts then do what
// prefers-reduced-motion does); Particle water off and Sound off leave out the template blocks marked <!--sc:water-->
// and <!--sc:sound--> (and draw those marked <!--sc:!sound-->), so the page has no canvas, no meter and no shore.js,
// or no sound player. Particle water off also writes data-water="off" on <html> (step 45), which takes the drift's still
// picture off the ground (look.css). The markers themselves are never drawn.
//
// Schema 10 (step 41): the Podcast section, a fixed one, with the show's links drawn here and the winners' episodes by the
// browser (ui.js) from /api/results and /api/events. With no link to the show it is drawn hidden, and so are the links to
// it, until the browser has an episode to put in it: with neither, the page shows nothing of it.

import { escText, escAttr, safeHref, text, rich, pick, hideLinks } from './rich.js';
import { PAGES, SECTION_TYPES, LAYOUTS, LIBRARY, BANNER_TONES, THEMES, FORMS, browserWords, browserLists } from './spec.js';
import { themeOf } from './themes.js';
import { grounds } from './evening.js';
import { upgrade } from './upgrade.js';
import { venueToday, bannerDays, TIERS, hasMonths, inMonths, isCurrent, byTier } from '../../public/shared/rules.js';
import * as photos from '../../public/shared/photos.js';
import { socialProblem, cleanLink } from '../../public/shared/social.js';
import { podcastProblem } from '../../public/shared/podcast.js';

const TAG = /\{\{([taxrv]) ([a-z0-9_.]+)\}\}/g;

// The document's look: its colour set (Dusk unless it names one) and the three switches, each on unless the document
// says false.
export function lookOf(doc) {
  const t = doc && doc.theme !== null && typeof doc.theme === 'object' ? doc.theme : {};
  return { id: THEMES.includes(t.id) ? t.id : 'dusk', motion: t.motion !== false, water: t.water !== false, sound: t.sound !== false };
}

// A template with its switch blocks kept or left out. A block is its markers on lines of their own:
// <!--sc:water-->\n...<!--/sc:water-->\n is drawn while the switch is on, <!--sc:!sound-->...<!--/sc:!sound-->\n while it is off.
// From step 39 <!--sc:social--> is drawn while the document has a social link to show, and from step 41 <!--sc:show-->
// while it has a link to the podcast.
// From step 46 <!--sc:editor--> is drawn in the Editor's frame only: what a note says to the team and not to a visitor.
const BLOCK = /<!--sc:(!?)(motion|water|sound|social|show|editor)-->\n([\s\S]*?)<!--\/sc:\1\2-->\n/g;
export function switchBlocks(tpl, look) {
  return tpl.replace(BLOCK, (m, not, name, inner) => ((look[name] !== false) !== (not === '!') ? inner : ''));
}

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
      return { html: { button: '<button type="button" class="lk-btn lk-clear lk-40" data-sc-open="contact">' + w('faq.ask.button') + '</button>' } };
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

// Step 39: the links to the team's groups and profiles that can be drawn: a label, and an address the shared rule takes.
export function socialOf(doc) {
  const list = doc && doc.lists && Array.isArray(doc.lists.social) ? doc.lists.social : [];
  return list.filter((s) => s && typeof s.label === 'string' && s.label.trim() && !socialProblem(s.network, s.url));
}
// One as the kit's icon link (docs/look.md): the network's own glyph from the one file that holds them all, the label as
// its name and in its tooltip. It opens in the same tab, as every link in the footer does.
function socialLink(s) {
  return '<li><a class="lk-icon lk-iconlink" href="' + escAttr(s.url) + '" rel="noopener noreferrer" aria-label="' + escAttr(s.label) + '">'
    + '<svg aria-hidden="true" viewBox="0 0 24 24"><use href="/look/social/icons.svg#' + escAttr(s.network) + '"/></svg>'
    + '<span class="lk-tip" aria-hidden="true">' + escText(s.label) + '</span></a></li>';
}

// Step 41: the links to the show that can be drawn: a word, and an address the shared rule takes for its place.
export function showLinksOf(doc) {
  const list = doc && doc.lists && Array.isArray(doc.lists.podcast) ? doc.lists.podcast : [];
  return list.filter((s) => s && typeof s.label === 'string' && s.label.trim() && typeof s.service === 'string' && !podcastProblem(s.url, s.service || 'none'));
}
// Each place's glyph in the same file. Simple Icons has none for Buzzsprout, so it takes the site's own headphones.
const SHOW_GLYPHS = { spotify: 'spotify', apple: 'applepodcasts', youtube: 'youtube', buzzsprout: 'headphones' };
// One as the kit's icon link with its word beside it (docs/look.md). The word is its name, so it has no tooltip.
function showLink(s) {
  return '<li><a class="lk-icon lk-iconlink lk-worded" href="' + escAttr(s.url) + '" rel="noopener noreferrer">'
    + '<svg aria-hidden="true" viewBox="0 0 24 24"><use href="/look/social/icons.svg#' + SHOW_GLYPHS[s.service] + '"/></svg>'
    + '<span>' + escText(s.label) + '</span></a></li>';
}
// With no link to the show, a link to the section waits hidden (data-sc-podcast) as the section does; one in a sentence
// keeps its words, unlinked.
function waitLinks(html) {
  return html.replace(/<a\b([^>]*?\shref="#podcast"[^>]*)>([\s\S]*?)<\/a>/g, (m, attrs, inner) => (/\sclass="[^"]*\blnk\b/.test(attrs) ? inner
    : '<a' + attrs + ' data-sc-podcast hidden>' + inner + '</a>'));
}

// The words and lists a page's browser code reads, as one JSON block. < is written <, so no word can close the
// script element; the JSON parser reads it back as <.
// In the Editor's frame the block also says preview: true, which lets site.js take the Editor's live changes.
// From step 13 it also carries, only when there are any: hidden, the sections not shown everywhere (for the links the
// browser draws), and media, the photos the library sections show (so a tap opens them in the viewer).
// From step 15 the home page's block also carries forms, the four forms' questions, and version, the number of the
// version drawn (0 for the default document), which the forms send back so the server checks the answers against the
// questions this page asked. The gallery and the pay page have no forms and carry neither.
// From step 39 it also carries, when there are any, sponsors: those with months, for the event cards and the board.
export function siteData(doc, page, frame = false, extra = {}) {
  const words = {}, lists = {};
  const all = doc.words || {};
  for (const k of [...browserWords(page), ...(extra.bitcoin ? browserWords('bitcoin') : [])]) if (Object.prototype.hasOwnProperty.call(all, k)) words[k] = all[k];
  for (const k of browserLists(page)) if (doc.lists && Object.prototype.hasOwnProperty.call(doc.lists, k)) lists[k] = doc.lists[k];
  const out = { words, lists };
  if (page === 'home') {
    const forms = {};
    for (const f of FORMS) forms[f] = { questions: (doc.forms && doc.forms[f] && Array.isArray(doc.forms[f].questions)) ? doc.forms[f].questions : [] };
    out.forms = forms;
    out.version = versionNumber(extra.version);
  }
  if (frame) out.preview = true;
  if (extra.hidden && Object.keys(extra.hidden).length) out.hidden = extra.hidden;
  if (extra.media && Object.keys(extra.media).length) out.media = extra.media;
  if (extra.sponsors && extra.sponsors.length) out.sponsors = extra.sponsors;
  return JSON.stringify(out).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

// ---------------------------------------------------------------- the Editor's marks
// In the Editor's frame only, each element that holds words gets data-sc-key="<key> <key>", with data-sc-whole when
// the word is all the element holds (so the frame may redraw it as it is typed), and data-sc-attr="alt=<key>" for
// words in attributes. Values outside the words are marked by where they live in the document: the Register button
// /nav/register, the prize /lists/prize, the header's links /nav/links, the footer's columns /footer/columns, the social
// links /lists/social, a sponsor /lists/sponsors/<its place>/name. Each
// home section's first element gets data-sc-section="<type>". Attributes only: the layout does not change.
//
// The templates are 0.2's own markup, so a small scanner is enough: it keeps a stack of open elements, skips the head,
// scripts and styles, and notes where each opening tag ends. The result is kept per template.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const V_KEYS = { register: '/nav/register', prize: '/lists/prize' };
const X_KEYS = { nav: '/nav/links', footer_columns: '/footer/columns', social: '/lists/social', show_links: '/lists/podcast' };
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
  // A library section's own words (c.<field>) are marked lib:<section id>.<field>.
  const keyOf = (name) => (section && name.startsWith('c.') ? 'lib:' + section + '.' + name.slice(2) : name);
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
      for (let a = ATTR_TAG.exec(m[3]); a; a = ATTR_TAG.exec(m[3])) attrs.push(a[1].toLowerCase() + '=' + keyOf(a[2]));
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
    if (kind === 't' || kind === 'r') { f.keys.push(keyOf(name)); f.sole = f.parts === 1 ? name : null; }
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

// content: a library section's own words, for the c.<field> tags.
function fillTemplate(tpl, doc, page, slots, values, marks, section, content = null) {
  tpl = switchBlocks(tpl, { ...lookOf(doc), social: socialOf(doc).length > 0, show: showLinksOf(doc).length > 0, editor: !!marks });
  if (marks) tpl = markTemplate(tpl, section);
  return tpl.replace(TAG, (m, kind, name) => {
    if (content && name.startsWith('c.') && kind !== 'x' && kind !== 'v') {
      const v = content[name.slice(2)];
      const str = typeof v === 'string' ? v : '';
      return kind === 't' ? text(str) : kind === 'r' ? rich(str) : escAttr(str);
    }
    if (kind === 't') { const sv = serverVars(doc, name); return text(word(doc, name), sv.vars, sv.html); }
    if (kind === 'a') return attrWord(doc, name);
    if (kind === 'r') { const sv = serverVars(doc, name); return rich(word(doc, name), sv.vars, sv.html); }
    if (kind === 'v') return escText(values[name] == null ? '' : values[name]);
    if (!Object.prototype.hasOwnProperty.call(slots, name)) throw new Error('template_slot_unknown');
    return typeof slots[name] === 'function' ? slots[name]() : slots[name];
  });
}

// ---------------------------------------------------------------- schema 2: show, layouts, library, banner
// Each 0.2 section's anchor on the page (intro and records have none).
export const ANCHOR_OF = { hero: 'top', lanes: 'lanes', board: 'board', podcast: 'podcast', events: 'events', reel: 'reel', book: 'book', crew: 'crew', faq: 'faq' };
const isLibrary = (s) => !!(s && Object.prototype.hasOwnProperty.call(LIBRARY, s.type));
const firstLayout = (type) => (LAYOUTS[type] && LAYOUTS[type][0] ? LAYOUTS[type][0].id : null);

// A section's anchor id: the 0.2 anchor, or a library section's own id.
export function anchorOf(s) {
  if (!s) return null;
  if (isLibrary(s)) return typeof s.id === 'string' ? s.id : null;
  return ANCHOR_OF[s.type] || null;
}

// { <anchor id>: show } for each section with an anchor that is not shown everywhere.
export function hiddenOf(doc) {
  const out = {};
  for (const s of doc.sections || []) {
    const a = anchorOf(s);
    if (a && s.show && s.show !== 'all') out[a] = s.show;
  }
  return out;
}

// The ready, shown media item of that kind with that id, or null.
function mediaOf(media, id, kind) {
  const m = id && media && Object.prototype.hasOwnProperty.call(media, id) ? media[id] : null;
  return m && m.kind === kind && typeof m.url === 'string' && typeof m.thumb_url === 'string' ? m : null;
}
function shownPhotos(media, ids) {
  return (Array.isArray(ids) ? ids : []).map((id) => mediaOf(media, id, 'photo')).filter(Boolean);
}

// ---- the sponsors (step 39): one list for the site, lists.sponsors
const sponsorList = (doc) => (doc && doc.lists && Array.isArray(doc.lists.sponsors) ? doc.lists.sponsors : []).filter((sp) => sp && typeof sp.name === 'string');
// A page may be served from the CDN for up to a day after it was drawn, and then once more while it is drawn again.
// So a section of current sponsors also draws, hidden, those who become current within two days, and site.js shows
// and hides them by the visitor's own New York day.
const SOON = 2;
function dayAfter(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
// Whom a Sponsors section draws, by tier: [{ sponsor, at (its place in the list), now }].
export function sponsorsIn(s, doc, today) {
  const all = !!(s.content && s.content.which === 'all'), soon = dayAfter(today, SOON);
  const at = new Map(sponsorList(doc).map((sp) => [sp, doc.lists.sponsors.indexOf(sp)]));
  return byTier([...at.keys()].filter((sp) => all || isCurrent(sp, today) || inMonths(sp, soon)))
    .map((sp) => ({ sponsor: sp, at: at.get(sp), now: all || isCurrent(sp, today) }));
}
// What the event cards and the board need of the sponsors with months: { name, tier, from, to }, and a link and a logo
// ({ src, width, height }) where there is one.
function eventSponsors(doc, media) {
  return sponsorList(doc).filter(hasMonths).map((sp) => {
    const out = { name: sp.name, tier: sp.tier || '', from: sp.from, to: sp.to };
    const link = sponsorLink(sp), logo = mediaOf(media, sp.logo, 'photo');
    if (link) out.link = link;
    if (logo) out.logo = { src: logo.thumb_url, width: logo.width, height: logo.height };
    return out;
  });
}
function sponsorLink(sp) {
  const url = typeof sp.link === 'string' ? cleanLink(sp.link).url : '';
  return /^https:\/\//.test(url) && safeHref(url) ? url : '';
}

// What a library section draws, or null when it has nothing to show (photos with none ready and shown, a video
// section without its video, a Sponsors section with nobody to thank).
export function libraryParts(s, media, doc = null, today = nyToday()) {
  const c = s.content || {};
  switch (s.type) {
    case 'sponsors': { const list = sponsorsIn(s, doc, today); return list.length ? { sponsors: list } : null; }
    case 'photos': { const list = shownPhotos(media, c.photos); return list.length ? { photos: list } : null; }
    case 'video': { const v = mediaOf(media, c.video, 'video'); return v ? { video: v } : null; }
    case 'text_image': return { photo: mediaOf(media, c.photo, 'photo') };
    case 'quote': return { photo: s.layout === 'photo' ? mediaOf(media, c.photo, 'photo') : null };
    default: return {};
  }
}

// The photos the library sections show, for the viewer: { <id>: item }.
export function libraryMedia(doc, media) {
  const out = {};
  for (const s of doc.sections || []) {
    if (!isLibrary(s) || s.show === 'none') continue;
    const parts = libraryParts(s, media);
    if (!parts) continue;
    for (const m of (parts.photos || []).concat(s.type === 'text_image' && parts.photo ? [parts.photo] : [])) out[m.id] = m;
  }
  return out;
}

// Every media id a document names: the share picture, the library sections' photos and videos, and the sponsors' logos.
export function mediaIdsOf(doc) {
  const ids = new Set();
  const add = (v) => { if (typeof v === 'string' && v) ids.add(v); };
  add(doc && doc.meta && doc.meta.share_image);
  sponsorList(doc).forEach((sp) => add(sp.logo));
  for (const s of (doc && Array.isArray(doc.sections) ? doc.sections : [])) {
    if (!isLibrary(s) || !s.content) continue;
    const c = s.content;
    add(c.photo); add(c.video);
    if (Array.isArray(c.photos)) c.photos.forEach(add);
  }
  return [...ids];
}

// Where a document uses each media item, in words, for the Media tab's warning (step 13): { <id>: [label, ...] }.
// Labels only: "the share picture", 'the Text and image section "Our story"'. A section hidden everywhere uses nothing.
export function mediaUsesOf(doc) {
  const out = {};
  const add = (id, label) => {
    if (typeof id !== 'string' || !id) return;
    (out[id] = out[id] || []);
    if (!out[id].includes(label)) out[id].push(label);
  };
  add(doc && doc.meta && doc.meta.share_image, 'the share picture');
  sponsorList(doc).forEach((sp) => add(sp.logo, 'the sponsor \u201c' + sp.name.trim() + '\u201d'));
  for (const s of (doc && Array.isArray(doc.sections) ? doc.sections : [])) {
    if (!isLibrary(s) || !s.content || s.show === 'none') continue;
    const c = s.content;
    const name = String(c.heading || c.who || s.id).trim();
    const label = 'the ' + LIBRARY[s.type].label + ' section \u201c' + name + '\u201d';
    add(c.photo, label); add(c.video, label);
    if (Array.isArray(c.photos)) c.photos.forEach((id) => add(id, label));
  }
  return out;
}

function dims(m) {
  return Number.isInteger(m.width) && Number.isInteger(m.height) ? ' width="' + m.width + '" height="' + m.height + '"' : '';
}
const srcset = (m, place) => photos.html(photos.cover(m.thumb_url, place, m.width, m.height));
// A photo tile, as ui.js draws one: the thumbnail, and a tap opens the viewer (data-light m:<id>). Step 30: a media
// card (lk-media), its caption in a glass caption pill (lk-caption). Step 38: place is where it is drawn, for the
// optimized copies in srcset (public/shared/photos.js).
function tile(m, caption, place) {
  const cap = caption && (m.caption || m.date_label)
    ? '<span class="lk-caption lk-flat lib-cap"><b>' + escText(m.caption || '') + '</b><small>' + escText(m.date_label || '') + '</small></span>' : '';
  return '<button type="button" class="ph lk-media" data-light="m:' + escAttr(m.id) + '"><img src="' + escAttr(m.thumb_url) + '"' + srcset(m, place) + ' alt="' + escAttr(m.alt || '')
    + '"' + dims(m) + ' loading="lazy" decoding="async"' + (m.focus ? ' style="object-position:' + escAttr(m.focus) + '"' : '') + '>' + cap + '</button>';
}
// The video's address goes in data-src: ui.js gives it its src when it comes within about a screen (step 17). Step 30:
// drawn as the reel is, a media card with a glass play pill until it plays, its caption in a glass caption pill.
const PLAY = '<span class="lk-icon lk-flat reel-go" aria-hidden="true"><svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg></span>';
function videoHtml(v) {
  const poster = photos.poster(v.thumb_url); // the original beside it, which ui.js puts back if this one is refused
  return '<figure class="reel"><video data-src="' + escAttr(v.url) + '" poster="' + escAttr(poster) + '"'
    + (poster !== v.thumb_url ? ' data-poster="' + escAttr(v.thumb_url) + '"' : '') + dims(v)
    + ' playsinline controls preload="metadata" aria-label="' + escAttr(v.caption || '') + '"></video>' + PLAY
    + (v.caption ? '<figcaption><b class="lk-caption lk-flat">' + escText(v.caption) + '</b></figcaption>' : '') + '</figure>';
}
// A button's opening and closing tags: window:signup opens sign-up for the featured event and hides with it (ui.js
// hides every data-sc-feat while no event is ahead), window:<name> opens that window, anything else is a link.
function linkTags(target, cls, mark) {
  const m = /^window:([a-z]+)$/.exec(String(target || ''));
  if (m && m[1] === 'signup') return ['<button type="button" class="' + cls + '" data-sc-open="reg" data-sc-feat' + mark + '>', '</button>'];
  if (m) return ['<button type="button" class="' + cls + '" data-sc-open="' + escAttr(m[1]) + '"' + mark + '>', '</button>'];
  return ['<a class="' + cls + '" href="' + href(target) + '"' + mark + '>', '</a>'];
}

// One sponsor in a section: their logo on white, or their name, linked to their site when they have one.
function sponsorTile({ sponsor: sp, at, now }, media, frame) {
  const logo = mediaOf(media, sp.logo, 'photo'), link = sponsorLink(sp);
  const inner = logo
    ? '<img src="' + escAttr(logo.thumb_url) + '"' + photos.html(photos.logo(logo.thumb_url, logo.width, logo.height)) + ' alt="' + escAttr(sp.name) + '"' + dims(logo) + ' loading="lazy" decoding="async">'
    : '<span>' + escText(sp.name) + '</span>';
  return '<li' + (hasMonths(sp) ? ' data-from="' + escAttr(sp.from) + '" data-to="' + escAttr(sp.to) + '"' : '') + (now ? '' : ' hidden')
    + (frame ? ' data-sc-key="/lists/sponsors/' + at + '/name"' : '') + '>'
    + (link ? '<a class="lib-logo" href="' + escAttr(link) + '" rel="noopener noreferrer">' + inner + '</a>' : '<div class="lib-logo">' + inner + '</div>') + '</li>';
}
const TIER_WORDS = { founding: 'sponsors.tier.founding', gold: 'sponsors.tier.gold', silver: 'sponsors.tier.silver', bronze: 'sponsors.tier.bronze', in_kind: 'sponsors.tier.in_kind' };
// A section's sponsors: each tier under its heading, then those with no tier. With no tiers, one plain list. data-current
// is a section of current sponsors, whose months site.js looks at again.
function sponsorsHtml(s, parts, doc, media, frame) {
  const cur = s.content && s.content.which === 'all' ? '' : ' data-current';
  const tiles = (list) => list.map((x) => sponsorTile(x, media, frame)).join('');
  const hide = (list) => (list.some((x) => x.now) ? '' : ' hidden');
  const of = (tier) => parts.sponsors.filter((x) => (TIERS.includes(x.sponsor.tier) ? x.sponsor.tier : '') === tier);
  const groups = TIERS.map((t) => ({ t, list: of(t) })).filter((g) => g.list.length)
    .map(({ t, list }) => '<div class="lib-tier"' + hide(list) + '><h3 class="lib-tier-h"' + (frame ? ' data-sc-key="' + TIER_WORDS[t] + '" data-sc-whole' : '') + '>' + escText(word(doc, TIER_WORDS[t])) + '</h3>\n'
      + '  <ul class="lib-logos"' + cur + '>' + tiles(list) + '</ul></div>');
  const rest = of('');
  if (rest.length) groups.push('<ul class="lib-logos' + (groups.length ? ' lib-rest' : '') + '"' + (groups.length ? hide(rest) : '') + cur + '>' + tiles(rest) + '</ul>');
  return groups.join('\n  ');
}

// A library section's {{x}} slots. mk(field): the click-to-edit mark for a word drawn here, in the Editor's frame.
function librarySlots(s, parts, media, mk, doc, frame) {
  const c = s.content || {};
  return {
    photo: () => {
      if (!parts.photo) return '';
      if (s.type === 'quote') return '<img class="lib-q-photo lk-media" src="' + escAttr(parts.photo.thumb_url) + '"' + srcset(parts.photo, 'quote') + ' alt="' + escAttr(parts.photo.alt || '') + '"' + dims(parts.photo) + ' loading="lazy" decoding="async">';
      return '  <figure class="lib-photo">' + tile(parts.photo, false, 'text_image')
        + (c.caption ? '<figcaption' + mk('caption') + '>' + escText(c.caption) + '</figcaption>' : '') + '</figure>\n';
    },
    photos: () => (parts.photos || []).map((m) => tile(m, c.captions === true, s.layout === 'two' ? 'photos_two' : s.layout === 'four' ? 'tile' : 'photos_three')).join(''),
    video: () => (parts.video ? '  ' + videoHtml(parts.video) + '\n' : ''),
    button: () => {
      // Step 47: a Ledge in both layouts.
      const [open, close] = linkTags(c.target, 'lk-btn lk-ledge lk-48', mk('button'));
      return open + escText(c.button || '') + close;
    },
    sponsors: () => sponsorsHtml(s, parts, doc, media, frame),
    numbers: () => (Array.isArray(c.numbers) ? c.numbers : []).map((n, i) => '<div class="lk-well lk-stat"><dt' + mk('numbers.' + i + '.label') + '>' + escText((n && n.label) || '')
      + '</dt><dd class="num lk-num"' + mk('numbers.' + i + '.value') + '>' + escText((n && n.value) || '') + '</dd></div>').join(''),
  };
}

// Adds classes to the first element of a section's HTML.
function addClasses(html, classes) {
  if (!classes.length) return html;
  const cls = classes.join(' ');
  return html.replace(/^(\s*<[a-z]+)([^>]*)>/, (m, open, attrs) => (/\sclass="/.test(attrs)
    ? open + attrs.replace(/(\sclass=")([^"]*)"/, (x, a, c) => a + c + ' ' + cls + '"') + '>'
    : open + ' class="' + cls + '"' + attrs + '>'));
}

// The classes a section's root gets: its layout when not the first (a quote "With photo" only with its photo, else it
// draws as Large), and where it shows. A text-and-image section without its photo draws as text only (lib-solo).
function sectionClasses(s, parts) {
  const out = [];
  let layout = s.layout;
  if (s.type === 'quote' && layout === 'photo' && !(parts && parts.photo)) layout = firstLayout('quote');
  if (s.type === 'text_image' && !(parts && parts.photo)) out.push('lib-solo');
  if (layout && layout !== firstLayout(s.type)) out.push('l-' + layout);
  if (s.show === 'phone' || s.show === 'computer') out.push('sc-' + s.show);
  return out;
}

// Step 46: a section's place in the evening: its own stop and the one above it, and its band, which paints them
// (look.css, lk-eve). The hero has its own sky, so none.
const evening = ({ at, from }) => '--eve:var(--eve-' + at + ');--eve-up:var(--eve-' + from + ')';
function onGround(html, ground) {
  return addClasses(html, ['lk-eve']).replace(/^(\s*<[a-z]+[^>]*)>/, (m, open) => open + ' style="' + evening(ground) + '">\n <i class="lk-band" aria-hidden="true"></i>');
}

// Does the page need public/sections.css? Only for something the default document never has.
function needsStyles(doc, page, bannerDrawn) {
  if (page === 'pay') return false;
  if (bannerDrawn) return true;
  if (page !== 'home') return false;
  if (!lookOf(doc).sound) return true;
  return (doc.sections || []).some((s) => s && (s.show === 'phone' || s.show === 'computer'
    || (s.show !== 'none' && (isLibrary(s) || (s.layout && s.layout !== firstLayout(s.type))))));
}

// The New York day of a moment, as YYYY-MM-DD: public/shared/rules.js's venueToday, which the browser runs too.
export function nyToday(at = new Date()) {
  return venueToday(at);
}

// The banner by its days, New York days, inclusive: 'off' (off, or without words), 'ended' (after its last day: not
// drawn), 'waiting' (before its first day: drawn hidden, and site.js shows it on the day) or 'showing'. The date rule
// is bannerDays in public/shared/rules.js, the one copy: site.js runs the same one (SCRULES.bannerShows).
export function bannerState(b, today) {
  if (!b || b.on !== true || typeof b.words !== 'string' || !b.words.trim()) return 'off';
  return bannerDays(typeof b.starts === 'string' ? b.starts : '', typeof b.ends === 'string' ? b.ends : '', today);
}

function bannerLine(b, state, frame) {
  const tone = Object.prototype.hasOwnProperty.call(BANNER_TONES, b.tone) ? b.tone : 'gold';
  return '<div class="sc-banner t-' + tone + '" role="note" data-sc-banner'
    + (b.starts ? ' data-starts="' + escAttr(b.starts) + '"' : '') + (b.ends ? ' data-ends="' + escAttr(b.ends) + '"' : '')
    + (state === 'waiting' ? ' hidden' : '') + '><p class="sc-banner-in"' + (frame ? ' data-sc-key="/nav/banner/words"' : '') + '>'
    + rich(b.words) + '</p></div>\n';
}

function versionNumber(v) {
  return Number.isInteger(v) && v >= 0 ? v : 0;
}

// The thin line a shared preview link carries at the top of the page.
function previewBar(text) {
  return '<div class="sc-preview-bar" role="note">' + escText(text) + '</div>\n';
}

// The page as HTML. page is 'home', 'gallery' or 'pay'. shareImage is the share picture's address when the document
// names a photo that is on the site (public_site() resolves it), or null. version is the version's number (0 for the
// default document). preview, only for api/page.js's preview mode: { frame } for the Editor's frame (marks, and
// preview: true in the words block), or { banner } with the banner's words for a shared link.
// media: { <id>: item } the ready, shown media rows the document names (lib/media.js publicItemOf's shape). today: the
// New York day for the banner (by default, now). deployment and speedInsights (step 17): see tagAssets and
// withSpeedInsights below; api/page.js passes them from the environment, and without them nothing is added.
// bitcoin (step 51), for the pay page: 'on' while paying in bitcoin is on, 'sample' for the sample invoice; without it the
// page has none of its words and none of its files.
export function render(doc, page, { templates, shareImage = null, version = 0, preview = null, media = {}, today = null, deployment = null, speedInsights = null, bitcoin = null } = {}) {
  if (!PAGES.includes(page)) throw new Error('page_unknown');
  doc = upgrade(doc);
  media = media || {};
  const meta = doc.meta || {};
  const pm = (meta.pages && meta.pages[page]) || {};
  const nav = doc.nav || {};
  const look = lookOf(doc);
  const theme = themeOf(look.id);
  const values = {
    title: pm.title || '',
    theme_color: page === 'home' ? theme.evening : theme.theme_color,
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
  // What a shared link and a search result read (step 13), from the page's title and description, the site's name and
  // the share picture. No new words.
  const image = shareImage && /^https:\/\/[^\s"'<>`\\]+$|^\/[^\s"'<>`\\]*$/.test(shareImage) ? shareImage : null;
  slots.share = '<meta property="og:type" content="website">\n'
    + '<meta property="og:site_name" content="' + escAttr(word(doc, 'site.name')) + '">\n'
    + '<meta property="og:title" content="' + escAttr(pm.title || '') + '">\n'
    + (pm.description ? '<meta property="og:description" content="' + escAttr(pm.description) + '">\n' : '')
    + (image ? '<meta property="og:image" content="' + escAttr(image) + '">\n' : '')
    + '<meta name="twitter:card" content="' + (image ? 'summary_large_image' : 'summary') + '">\n';
  const banner = nav.banner || null;
  const bstate = page === 'pay' ? 'off' : bannerState(banner, today || nyToday());
  const bannerDrawn = bstate === 'showing' || bstate === 'waiting';
  slots.banner = bannerDrawn ? bannerLine(banner, bstate, frame) : '';
  slots.styles = needsStyles(doc, page, bannerDrawn) ? '<link rel="stylesheet" href="' + (page === 'home' ? 'sections.css' : '/sections.css') + '">\n' : '';
  // The colour set's stylesheet, last in <head> so its tokens win over the page's own (Dusk has none).
  slots.theme = theme.stylesheet ? '<link rel="stylesheet" href="' + escAttr(theme.stylesheet) + '">\n' : '';
  const day = today || nyToday();
  const hidden = page === 'home' ? hiddenOf(doc) : {};
  // Step 39: a library section with nothing to show is not drawn, so a link to it is not either (the Editor says so).
  if (page === 'home') for (const s of doc.sections || []) if (isLibrary(s) && s.show !== 'none' && !libraryParts(s, media, doc, day)) hidden[s.id] = 'none';
  const libMedia = page === 'home' ? libraryMedia(doc, media) : {};
  // Step 19: the shared modules first (public/shared/), then site.js; every script after them is deferred, so they all
  // run in document order once the page is parsed. The pay page needs no rules, and the sunset for its receipt (step 50).
  const root = page === 'home' ? '' : '/';
  const coin = page === 'pay' ? bitcoin : null;
  slots.site_data = '<script type="application/json" id="sc-site">' + siteData(doc, page, frame, { hidden, media: libMedia, sponsors: page === 'home' ? eventSponsors(doc, media) : null, version, bitcoin: coin }) + '</script>\n'
    + '<script type="module" src="' + root + 'shared/rich.js"></script>\n'
    + (page === 'pay' ? '' : '<script type="module" src="' + root + 'shared/rules.js"></script>\n'
      + '<script type="module" src="' + root + 'shared/photos.js"></script>\n')
    + '<script type="module" src="' + root + 'shared/sunset.js"></script>\n'
    + (coin ? '<script type="module" src="/shared/bitcoin.js"></script>\n' : '')
    + '<script defer src="' + root + 'site.js"></script>\n';
  slots.bitcoin_styles = coin ? '<link rel="stylesheet" href="/pay/bitcoin.css">\n' : '';
  slots.bitcoin = coin ? '<script defer src="/pay/bitcoin.js"></script>\n' + (coin === 'sample' ? '<script defer src="/pay/sample.js"></script>\n' : '') : '';
  // Step 38: the optimized copies of the two photos that are part of the page's design (site/templates/sections/).
  slots.crew_srcset = photos.html(photos.cover('media/a20.jpg', 'crew', 1280, 960));
  slots.events_side_srcset = photos.html(photos.cover('media/a13.jpg', 'events_side', 960, 1280));
  slots.nav = () => (nav.links || []).map(link).join('');
  slots.header = () => fillTemplate(templates.header, doc, page, slots, values, frame).replace(/\n$/, '');
  slots.footer_columns = () => ((doc.footer && doc.footer.columns) || [])
    .map((c) => '   <div><h3>' + escText(c.title) + '</h3>' + (c.links || []).map(link).join('') + '</div>').join('\n');
  slots.social = () => socialOf(doc).map(socialLink).join('');
  const showLinks = page === 'home' ? showLinksOf(doc) : [];
  slots.show_links = () => showLinks.map(showLink).join('');
  slots.podcast_wait = showLinks.length ? '' : ' data-sc-podcast hidden';
  slots.footer = () => fillTemplate(templates.footer, doc, page, slots, values, frame);
  // Drawn before the page, for the footer's ground follows the last section's.
  const drawn = (page === 'home' ? doc.sections || [] : [])
    .filter((s) => s && s.show !== 'none' && templates.sections[s.type] && (SECTION_TYPES.includes(s.type) || isLibrary(s)))
    .map((s) => {
      if (!isLibrary(s)) {
        return [s, addClasses(fillTemplate(templates.sections[s.type], doc, page, slots, values, frame, s.type).replace(/\n$/, ''), sectionClasses(s, null))];
      }
      const parts = libraryParts(s, media, doc, day);
      if (!parts) return [s, ''];
      const mk = (field) => (frame ? ' data-sc-key="lib:' + s.id + '.' + field + '" data-sc-whole' : '');
      const local = { ...slots, ...librarySlots(s, parts, media, mk, doc, frame) };
      const html = fillTemplate(templates.sections[s.type], doc, page, local, { ...values, id: s.id }, frame, s.id, s.content || {});
      return [s, addClasses(html.replace(/\n$/, ''), sectionClasses(s, parts))];
    })
    .filter(([, html]) => html);
  const under = drawn.filter(([s]) => s.type !== 'hero');
  const eves = grounds(under.map(([s]) => s.show !== 'phone' && s.show !== 'computer' && !(s.type === 'podcast' && !showLinks.length)));
  values.foot_eve = evening(eves[eves.length - 1]);
  slots.sections = drawn.map(([s, html]) => (s.type === 'hero' ? html : onGround(html, eves[under.findIndex(([x]) => x === s)]))).join('\n\n');
  let html = fillTemplate(templates[page], doc, page, slots, values, frame);
  if (Object.keys(hidden).length) html = hideLinks(html, hidden);
  if (page === 'home' && !showLinks.length) html = waitLinks(html);
  const off = (look.motion ? '' : ' data-motion="off"') + (look.water ? '' : ' data-water="off"');
  if (off) html = html.replace('<html lang="en">', `<html lang="en"${off}>`);
  if (deployment) html = tagAssets(html, deployment);
  if (speedInsights && !preview) html = withSpeedInsights(html, speedInsights);

  if (!preview || !preview.banner) return html;
  return html.replace(/<body[^>]*>\n?/, (b) => b.replace(/\n?$/, '\n') + previewBar(preview.banner));
}

// Step 17. With Skew Protection on (api/page.js passes the deployment's id only then), every script and stylesheet of
// this site's own gets ?dpl=<id>&sc-dpl=<id>. Vercel serves a dpl file from the deployment that drew the page, then
// takes dpl out of the query before vercel.json's header rules (seen on the step 17 preview), so the year-long rule
// keys on sc-dpl, the same id under the site's own name. Only .js and .css paths on this site: never another site's
// address, a font preload (it must stay the address fonts.css names) or an image.
export const DEPLOYMENT_ID = /^[A-Za-z0-9_-]{1,100}$/;
function ownAsset(url) {
  return !/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//') && /\.(?:js|css)(?:$|\?)/.test(url) && !/[?&]dpl=/.test(url);
}
export function tagAssets(html, id) {
  if (typeof id !== 'string' || !DEPLOYMENT_ID.test(id)) return html;
  const tag = (attr) => (el) => el.replace(new RegExp('(\\s' + attr + '=")([^"]*)"'), (m, start, url) => (ownAsset(url)
    ? start + url + (url.includes('?') ? '&amp;' : '?') + 'dpl=' + id + '&amp;sc-dpl=' + id + '"' : m));
  return html
    .replace(/<script\b[^>]*>/g, tag('src'))
    .replace(/<link\b[^>]*>/g, (el) => (/\srel="stylesheet"/.test(el) ? tag('href')(el) : el));
}

// Step 17: Vercel Speed Insights' script, before </body>, when SPEED_INSIGHTS_SRC names it (a path on this site, such
// as /_vercel/speed-insights/script.js, so the pay page's CSP allows it). Not tagged: it is Vercel's, not the
// deployment's. No inline snippet, and never in the portal or a preview.
export function speedInsightsSrc(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  return v.length <= 200 && /^\/(?!\/)[^\s"'<>`\\]*$/.test(v) ? v : null;
}
export function withSpeedInsights(html, src) {
  const ok = speedInsightsSrc(src);
  const at = html.lastIndexOf('</body>');
  if (!ok || at < 0) return html;
  return html.slice(0, at) + '<script defer src="' + escAttr(ok) + '"></script>\n' + html.slice(at);
}

// Every tag in a template, for the key test: [{ kind, name }].
export function templateTags(tpl) {
  const out = [];
  String(tpl).replace(TAG, (m, kind, name) => { out.push({ kind, name }); return m; });
  return out;
}
