// Brings a site document saved under an older schema up to the current one (spec.js SCHEMA). It runs before every
// check and every drawing: api/page.js, the portal's GET site and GET site/version (so the Editor only ever sees the
// current schema), and every save and publish. A version saved under schema 1 stays as it was in the database until it
// is saved again: a restored schema 1 to 13 version becomes schema 14 at its first save. The steps run one after
// another, so a schema 1 document goes through 1 -> 2, 2 -> 3 and so on to 13 -> 14. Pure; never
// throws for a document it cannot read, which the validator then refuses.
//
// 1 -> 2 (step 13): each section's visible true becomes show 'all' and false 'none'; each gets its type's first layout
// (0.2's own, which adds no class and no markup) and its type as its id; nav gains the announcement banner, switched
// off and empty. Nothing else changes, so the page draws the same, word for word.
//
// 2 -> 3 (step 14): the theme, a string ('start-line'), becomes { id: <that string>, motion: true, water: true,
// sound: true }: the same theme with every switch on, so the page draws the same, pixel for pixel.
//
// 3 -> 4 (step 15): forms, the four forms' questions, each list empty; and the words step 15 added (the checks the
// browser makes on answers, "Not answered", "Your answers"), with their default text, where the document lacks them.
// With no questions none of them shows, so the page draws the same, pixel for pixel.
//
// 4 -> 5 (step 25): the words of the waitlist window (WORDS_25), with their default text, where the document lacks
// them. The window opens only for an event with no spot left, so with spots on every event the page draws the same.
//
// 5 -> 6 (step 28, 0.6): the four colour sets replace the four themes. `start-line`, `blue-hour` and `low-tide` become
// `dusk` (Start Line's colours, carried on); `high-contrast` stays, rebuilt on the new look; the switches are kept as
// they are. The words the 0.6 parts need (WORDS_28: the phone menu's two, the hero card's See the board and the
// footer's Back to the start line) are added with their default text where the document lacks them, and the hero
// card's own Register (`hero.board.register`, WORDS_28_GONE) is removed: from 0.6 the card shows the header's
// Register words until step 29 gives it See the board. The page is drawn in the new look, on purpose.
//
// 6 -> 7 (step 37, 0.7): the words 0.6 left out. The countdown's four units and the drone line's "Soon" (WORDS_37) are
// added with their default text where the document lacks them. The spots on an event card say how many there are in
// all: `events.card.spots_left` may now use {total} beside {n}, and a document that still has 0.6's default
// ("{n} spots left") takes the new one, "{n} of {total} left"; the team's own words are kept as they are. The New tag's
// word (`events.card.new`, WORDS_37_GONE), which nothing ever drew, is removed.
//
// 7 -> 8 (step 39, 0.7): the social links and the sponsors, and the words they need (WORDS_39).
//   lists.social, the icons in the footer and the phone menu, takes the four groups and profiles the site starts with,
// where the document has no such list (one the team has emptied stays empty). The live site shows them as soon as the
// step is live.
//   lists.sponsors, the site's one list, takes the sponsors of every Sponsors section, in the sections' order, with their
// ids, no tier and no months. A sponsor that was in two sections goes in once: the same name, with the first section's
// logo and link, and the second's where the first had none. Nobody is dropped, so a document with more than the list may
// hold (three full sections: 48) keeps them all and does not pass the check: a draft opens, and the Editor asks for fewer
// before it saves; a published one would be drawn as the default. The live page had no such section when this was made.
// Each section then shows the current sponsors (`which`), which is everyone without months, so a page with one Sponsors
// section draws the same, pixel for pixel; where two sections had different lists, each now shows them all.
//   The footer's Sponsors link, while it still goes to the old site's page, goes to the first Sponsors section the page
// draws, when there is one.
//
// 8 -> 9 (step 40, 0.7): the six words of an event's flyers (WORDS_40), with their default text, where the document lacks
// them. They show only for an event with a flyer on the site, so with none the page draws the same, pixel for pixel.
//
// 9 -> 10 (step 41, 0.7): the podcast.
//   The Podcast section, the eleventh fixed type, goes in after the board, shown everywhere, wherever the team has moved
// the board to (at the end where a document has no board, which the validator refuses anyway). Its words and the board's
// two (WORDS_41) come with their default text, where the document lacks them, and lists.podcast, the places the show can
// be listened on, takes the three the old site had, where the document has no such list. The live site shows the section
// as soon as the step is live.
//   A header or footer link that still goes to the old site's podcast page goes to the section instead. Any other link
// called Podcast is the team's own, and is kept.
//
// 10 -> 11 (step 43, 0.8): the design notes go. The window about how the site was made was for reviewing the build: its
// words (every key under notes.) and the four lists only it read (LISTS_43_GONE) are removed. A link in the header or
// the footer that opened it goes, and so does a footer column left empty by that; a column that still has another link
// is kept, with its heading. A call to action whose button opened it opens sign-up, as a new one does, and keeps its own
// words. Everything else is the team's own and is kept, so the page draws the same but for that link.
//
// 11 -> 12 (step 46, 0.8): the last words from the build. The home page's title and description, each word in
// WORDS_46_WAS and the five FAQ answers in FAQ_46_WAS take the new default, only where the document still has the old
// one, letter for letter: anything the team wrote is kept as it is. The privacy window's points and last line become
// empty, for no policy is written yet, and an empty one is not drawn. The words of the parts that are gone go with them
// (WORDS_46_GONE: the particle count, the drone's empty place and the Tampa example), whoever wrote them, for nothing
// would draw them. The lanes' four new words and the privacy window's button (WORDS_46) come with their default text.
//
// 12 -> 13 (step 50, 0.8): the pay page names each of its states on its chip, and once paid it is a receipt. The sixteen
// words of that (WORDS_50) come with their default text, where the document lacks them. Nothing else changes.
//
// 13 -> 14 (step 51, 0.8): paying in bitcoin. The sixty-one words of the invoice, its receipt and its sample (WORDS_51)
// come with their default text, where the document lacks them. The pay page is sent them only while bitcoin is on (the
// 'bitcoin' bundle of spec.js), so nothing changes on the page until then.

import { SCHEMA, SECTION_TYPES, LAYOUTS, LIBRARY, BANNER_DEFAULT, FORMS_DEFAULT } from './spec.js';
import { DEFAULT_WORDS, DEFAULT_LISTS, DEFAULT_DOCUMENT } from './default.js';

// The words step 15 added.
export const WORDS_15 = [
  'form.pick', 'form.answer', 'form.tick', 'form.choose', 'form.number', 'form.number.min', 'form.number.max',
  'form.number.range', 'form.date', 'form.date.from', 'form.date.to', 'form.date.range', 'form.unanswered',
  'signup.step4.change.answers', 'signup.step4.answers',
];

// The words step 25 added: every key of the waitlist window.
export const WORDS_25 = Object.keys(DEFAULT_WORDS).filter((k) => k.startsWith('waitlist.'));

// The words step 28 added, and the one it removed.
export const WORDS_28 = ['header.menu', 'header.menu.close', 'hero.board.see', 'footer.top'];
export const WORDS_28_GONE = ['hero.board.register'];

// The words step 37 added, the one it removed, and 0.6's default for the spots on an event card.
export const WORDS_37 = ['hero.board.days', 'hero.board.hours', 'hero.board.minutes', 'hero.board.seconds', 'reel.drone.soon'];
export const WORDS_37_GONE = ['events.card.new'];
export const SPOTS_BEFORE_37 = '{n} spots left';

// The words step 39 added.
export const WORDS_39 = ['footer.social', ...Object.keys(DEFAULT_WORDS).filter((k) => k.startsWith('sponsors.'))];

// The words step 40 added.
export const WORDS_40 = ['events.card.flyer', 'events.card.flyer_alt', 'viewer.flyer', 'viewer.download', 'viewer.share', 'viewer.copied'];
export const OLD_SPONSORS_PAGE = 'https://sunset-circuit.com/sponsors';

// The words step 41 added.
export const WORDS_41 = ['board.listen', 'board.listen_to', ...Object.keys(DEFAULT_WORDS).filter((k) => k.startsWith('podcast.'))];
export const OLD_PODCAST_PAGE = /^https:\/\/(?:www\.)?sunset-circuit\.com\/podcast\/?$/;

// Step 43: the lists only the design notes read, and the target that opened them. Their words all began with notes.
export const LISTS_43_GONE = ['stats', 'fixes', 'design', 'catalogue'];
export const NOTES_WINDOW = 'window:notes';

// Step 46: the words it added, the words whose part is gone, and what the others said before.
// The words step 50 added.
export const WORDS_50 = ['confirming', 'declined', 'unfinished', 'cancel', 'pending', 'flagged', 'test', 'nothing', 'refunded', 'over', 'off', 'not_found', 'error', 'receipt']
  .map((k) => `pay.${k}.title`).concat('pay.receipt.paid', 'pay.receipt.paypal');
export const WORDS_51 = [
  'button', 'also', 'busy', 'invoice', 'held', 'sats', 'btc', 'rate', 'unit', 'ways', 'lightning', 'onchain',
  'lightning.line', 'lightning.out', 'onchain.line', 'lightning.code', 'onchain.code', 'copy', 'copied', 'copy.fail', 'wallet',
  'stages', 'stage.waiting', 'stage.seen', 'stage.paid', 'say.waiting', 'left.one', 'left.other', 'seen', 'seen.close',
  'short.title', 'short', 'short.rest', 'short.desk', 'out.title', 'out', 'new', 'closed.title', 'closed', 'failed',
  'flagged.already', 'flagged.mismatch', 'test.message', 'testing', 'elsewhere', 'receipt.paid', 'receipt.amount',
  'receipt.rate', 'receipt.network', 'receipt.when', 'receipt.number', 'receipt.pass', 'sample', 'sample.line', 'sample.event',
  'sample.try', 'sample.pay', 'sample.short', 'sample.out', 'sample.again', 'sample.wallet',
].map((k) => `pay.btc.${k}`);
export const WORDS_46 = ['lanes.first.next', 'lanes.beat.records', 'lanes.win.prize', 'lanes.win.leader', 'privacy.ask'];
export const WORDS_46_GONE = [
  'hero.meter.particles', 'hero.meter.note.fixed', 'hero.meter.note.phone', 'hero.meter.note.reduced',
  'reel.drone.title', 'reel.drone.soon', 'reel.drone.text', 'book.form.tampa',
  'book.tampa.city', 'book.tampa.toast',
];
export const WORDS_46_WAS = Object.freeze({
  'hero.meter.pause': "Pause",
  'hero.meter.play': "Play",
  'records.hint': "Best marks on the current leaderboard.",
  'results.hint': "Results as published on the current leaderboard",
  'media.from_site': "{when} · from the current Sunset Circuit gallery",
  'results.claim.none': "This result has no name on the live site.",
  'events.side.photo.caption': "The crate podium · Feb 22, 2026 · from the current site",
  'crew.photo.caption': "Medals all round · Feb 22, 2026 · from the current site",
  'sound.on': "Sound on. This set is generated in your browser, a stand-in for the team's music.",
  'book.est.sample': "Sample prices. The quote confirms the figure, and travel outside Jacksonville Beach is added there.",
  'faq.lede': "The current site links to an FAQ that is not there. This is the page, written from what the site already says.",
  'footer.small': "Sunset Circuit began as the Bitcoin Dash, and prizes are still paid in bitcoin. Start Line build, in review: prices, times and counts marked Sample are assumed for the demo, and nothing is charged.",
  'privacy.kicker': "Placeholder page",
  'privacy.intro': "The current site links to a privacy policy that does not exist yet. This design gives it a page and links it from every form.",
  'privacy.point.1': "Your email is used for the event you signed up for.",
  'privacy.point.2': "Updates about future events are a separate choice, off until you turn it on.",
  'privacy.point.3': "Photo permission is its own box at sign-up. Leave it unticked and you have not given permission.",
  'privacy.sample': "Policy wording to be supplied by Sunset Circuit.",
});
export const FAQ_46_WAS = Object.freeze({
  q2: "No. The current site says it plainly: everyone is welcome and the event is built for all fitness levels. Walk the 400 if you like. Your score is yours to beat next month.",
  q6: "At least 30 minutes before the start, so check-in is done before the first heat. For Dec 19 that means check-in from 3:30 pm for a 4:00 pm start.",
  q9: "If an event is cancelled for weather you get a full refund or a transfer to the next event. That is the wording on the rules page. The waiver page currently says the opposite, so the team needs to pick one.",
  q10: "It depends on the event, and the full price shows before you start. Free events ask for an email and nothing else. For Dec 19 the demo uses $20 for adults and $10 for youth.",
  q12: "Each challenge gives points by finishing place, and the points add up. The demo uses 10 for first and one fewer for each place after that.",
});
export const HOME_META_46_WAS = Object.freeze({
  title: 'Sunset Circuit Start Line',
  description: 'Sunset Circuit: the Start Line build, in review. Nothing is charged yet.',
});

// Step 14's theme ids and the colour set each becomes.
export const THEME_TO_SET = Object.freeze({ 'start-line': 'dusk', 'blue-hour': 'dusk', 'low-tide': 'dusk', 'high-contrast': 'high-contrast' });

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function from1(doc) {
  const out = { ...doc, schema: 2 };
  if (Array.isArray(doc.sections)) {
    out.sections = doc.sections.map((s) => {
      if (!isObj(s)) return s;
      const known = SECTION_TYPES.includes(s.type);
      const show = s.visible === true ? 'all' : s.visible === false ? 'none' : s.visible;
      return { id: known ? s.type : s.id, type: s.type, show, layout: known ? LAYOUTS[s.type][0].id : null };
    });
  }
  if (isObj(doc.nav) && !('banner' in doc.nav)) out.nav = { ...doc.nav, banner: { ...BANNER_DEFAULT } };
  return out;
}

function from2(doc) {
  const out = { ...doc, schema: 3 };
  if (typeof doc.theme === 'string') out.theme = { id: doc.theme, motion: true, water: true, sound: true };
  return out;
}

function from3(doc) {
  const out = { ...doc, schema: 4 };
  if (!('forms' in doc)) out.forms = JSON.parse(JSON.stringify(FORMS_DEFAULT));
  if (isObj(doc.words)) {
    const words = { ...doc.words };
    for (const k of WORDS_15) if (!(k in words)) words[k] = DEFAULT_WORDS[k];
    out.words = words;
  }
  return out;
}

function from4(doc) {
  const out = { ...doc, schema: 5 };
  if (isObj(doc.words)) {
    const words = { ...doc.words };
    for (const k of WORDS_25) if (!(k in words)) words[k] = DEFAULT_WORDS[k];
    out.words = words;
  }
  return out;
}

function from5(doc) {
  const out = { ...doc, schema: 6 };
  if (isObj(doc.theme) && Object.prototype.hasOwnProperty.call(THEME_TO_SET, doc.theme.id)) out.theme = { ...doc.theme, id: THEME_TO_SET[doc.theme.id] };
  if (isObj(doc.words)) {
    const words = { ...doc.words };
    for (const k of WORDS_28_GONE) delete words[k];
    for (const k of WORDS_28) if (!(k in words)) words[k] = DEFAULT_WORDS[k];
    out.words = words;
  }
  return out;
}

function from6(doc) {
  const out = { ...doc, schema: 7 };
  if (isObj(doc.words)) {
    const words = { ...doc.words };
    for (const k of WORDS_37_GONE) delete words[k];
    for (const k of WORDS_37) if (!(k in words)) words[k] = DEFAULT_WORDS[k];
    if (words['events.card.spots_left'] === SPOTS_BEFORE_37) words['events.card.spots_left'] = DEFAULT_WORDS['events.card.spots_left'];
    out.words = words;
  }
  return out;
}

const sponsorSections = (doc) => (Array.isArray(doc.sections) ? doc.sections : []).filter((s) => isObj(s) && s.type === 'sponsors');

// The site's one list of sponsors, from the lists the Sponsors sections had (schema 7 and before).
function sponsorsFrom(sections) {
  const out = [], byName = new Map(), ids = new Set();
  const nameOf = (sp) => (typeof sp.name === 'string' ? sp.name.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase() : '');
  sections.forEach((s, at) => {
    for (const sp of (isObj(s.content) && Array.isArray(s.content.sponsors) ? s.content.sponsors : [])) {
      if (!isObj(sp)) continue;
      const name = nameOf(sp), had = name ? byName.get(name) : null;
      // twice in one section was two tiles, and stays two
      if (had && had.at !== at) {
        if (had.item.logo == null && sp.logo != null) had.item.logo = sp.logo;
        if (!had.item.link && sp.link) had.item.link = sp.link;
        continue;
      }
      const item = { ...sp, logo: sp.logo === undefined ? null : sp.logo, link: sp.link === undefined ? '' : sp.link, tier: '', from: null, to: null };
      // another section's sponsor with the same id is another sponsor: the first free number after it
      if (typeof item.id === 'string' && ids.has(item.id) && at > 0) {
        let n = 2;
        while (ids.has(`${item.id.slice(0, 36)}-${n}`)) n += 1;
        item.id = `${item.id.slice(0, 36)}-${n}`;
      }
      ids.add(item.id);
      if (name && !had) byName.set(name, { at, item });
      out.push(item);
    }
  });
  return out;
}

function from7(doc) {
  const out = { ...doc, schema: 8 };
  if (isObj(doc.words)) {
    const words = { ...doc.words };
    for (const k of WORDS_39) if (!(k in words)) words[k] = DEFAULT_WORDS[k];
    out.words = words;
  }
  if (isObj(doc.lists)) {
    const lists = { ...doc.lists };
    if (!('social' in lists)) lists.social = JSON.parse(JSON.stringify(DEFAULT_LISTS.social));
    if (!('sponsors' in lists)) lists.sponsors = sponsorsFrom(sponsorSections(doc));
    out.lists = lists;
  }
  if (Array.isArray(doc.sections)) {
    out.sections = doc.sections.map((s) => {
      if (!isObj(s) || s.type !== 'sponsors' || !isObj(s.content)) return s;
      const { sponsors, ...content } = s.content;
      return { ...s, content: { ...content, which: 'which' in content ? content.which : 'current' } };
    });
  }
  const shown = sponsorSections(doc).find((s) => s.show !== 'none' && typeof s.id === 'string');
  if (shown && isObj(doc.footer) && Array.isArray(doc.footer.columns)) {
    out.footer = { ...doc.footer, columns: doc.footer.columns.map((c) => (!isObj(c) || !Array.isArray(c.links) ? c
      : { ...c, links: c.links.map((l) => (isObj(l) && l.target === OLD_SPONSORS_PAGE ? { ...l, target: '#' + shown.id } : l)) })) };
  }
  return out;
}

function from8(doc) {
  const out = { ...doc, schema: 9 };
  if (isObj(doc.words)) {
    const words = { ...doc.words };
    for (const k of WORDS_40) if (!(k in words)) words[k] = DEFAULT_WORDS[k];
    out.words = words;
  }
  return out;
}

function from9(doc) {
  const out = { ...doc, schema: 10 };
  if (isObj(doc.words)) {
    const words = { ...doc.words };
    for (const k of WORDS_41) if (!(k in words)) words[k] = DEFAULT_WORDS[k];
    out.words = words;
  }
  if (isObj(doc.lists) && !('podcast' in doc.lists)) out.lists = { ...doc.lists, podcast: JSON.parse(JSON.stringify(DEFAULT_LISTS.podcast)) };
  if (Array.isArray(doc.sections) && !doc.sections.some((s) => isObj(s) && s.type === 'podcast')) {
    const at = doc.sections.findIndex((s) => isObj(s) && s.type === 'board');
    out.sections = doc.sections.slice();
    out.sections.splice(at < 0 ? out.sections.length : at + 1, 0, { id: 'podcast', type: 'podcast', show: 'all', layout: LAYOUTS.podcast[0].id });
  }
  const here = (links) => links.map((l) => (isObj(l) && OLD_PODCAST_PAGE.test(l.target) ? { ...l, target: '#podcast' } : l));
  if (isObj(doc.nav) && Array.isArray(doc.nav.links)) out.nav = { ...doc.nav, links: here(doc.nav.links) };
  if (isObj(doc.footer) && Array.isArray(doc.footer.columns)) {
    out.footer = { ...doc.footer, columns: doc.footer.columns.map((c) => (!isObj(c) || !Array.isArray(c.links) ? c : { ...c, links: here(c.links) })) };
  }
  return out;
}

function from10(doc) {
  const out = { ...doc, schema: 11 };
  const opens = (l) => isObj(l) && l.target === NOTES_WINDOW;
  if (isObj(doc.words)) out.words = Object.fromEntries(Object.entries(doc.words).filter(([k]) => !k.startsWith('notes.')));
  if (isObj(doc.lists)) out.lists = Object.fromEntries(Object.entries(doc.lists).filter(([k]) => !LISTS_43_GONE.includes(k)));
  if (isObj(doc.nav) && Array.isArray(doc.nav.links)) out.nav = { ...doc.nav, links: doc.nav.links.filter((l) => !opens(l)) };
  if (isObj(doc.footer) && Array.isArray(doc.footer.columns)) {
    out.footer = { ...doc.footer, columns: doc.footer.columns.flatMap((c) => {
      if (!isObj(c) || !Array.isArray(c.links) || !c.links.some(opens)) return [c];
      const links = c.links.filter((l) => !opens(l));
      return links.length ? [{ ...c, links }] : [];
    }) };
  }
  if (Array.isArray(doc.sections)) {
    out.sections = doc.sections.map((s) => (isObj(s) && opens(s.content) ? { ...s, content: { ...s.content, target: LIBRARY.cta.starter.target } } : s));
  }
  return out;
}

function from11(doc) {
  const out = { ...doc, schema: 12 };
  if (isObj(doc.words)) {
    const words = Object.fromEntries(Object.entries(doc.words).filter(([k]) => !WORDS_46_GONE.includes(k))
      .map(([k, w]) => [k, w === WORDS_46_WAS[k] ? DEFAULT_WORDS[k] : w]));
    for (const k of WORDS_46) if (!(k in words)) words[k] = DEFAULT_WORDS[k];
    out.words = words;
  }
  const answers = Object.fromEntries(DEFAULT_LISTS.faq.flatMap((g) => g.items).map((x) => [x.id, x.a]));
  if (isObj(doc.lists) && Array.isArray(doc.lists.faq)) {
    const item = (x) => (isObj(x) && Object.prototype.hasOwnProperty.call(FAQ_46_WAS, x.id) && x.a === FAQ_46_WAS[x.id] ? { ...x, a: answers[x.id] } : x);
    out.lists = { ...doc.lists, faq: doc.lists.faq.map((g) => (isObj(g) && Array.isArray(g.items) ? { ...g, items: g.items.map(item) } : g)) };
  }
  const home = isObj(doc.meta) && isObj(doc.meta.pages) && doc.meta.pages.home;
  if (isObj(home)) {
    const next = { ...home };
    for (const k of Object.keys(HOME_META_46_WAS)) if (home[k] === HOME_META_46_WAS[k]) next[k] = DEFAULT_DOCUMENT.meta.pages.home[k];
    out.meta = { ...doc.meta, pages: { ...doc.meta.pages, home: next } };
  }
  return out;
}

function from12(doc) {
  const out = { ...doc, schema: 13 };
  if (isObj(doc.words)) {
    out.words = { ...doc.words };
    for (const k of WORDS_50) if (!(k in out.words)) out.words[k] = DEFAULT_WORDS[k];
  }
  return out;
}

function from13(doc) {
  const out = { ...doc, schema: 14 };
  if (isObj(doc.words)) {
    out.words = { ...doc.words };
    for (const k of WORDS_51) if (!(k in out.words)) out.words[k] = DEFAULT_WORDS[k];
  }
  return out;
}

const STEPS = { 1: from1, 2: from2, 3: from3, 4: from4, 5: from5, 6: from6, 7: from7, 8: from8, 9: from9, 10: from10, 11: from11, 12: from12, 13: from13 };

export function upgrade(doc) {
  if (!isObj(doc)) return doc;
  if (doc.schema === SCHEMA || !Object.prototype.hasOwnProperty.call(STEPS, doc.schema)) return doc;
  let out = JSON.parse(JSON.stringify(doc));
  while (out.schema !== SCHEMA && Object.prototype.hasOwnProperty.call(STEPS, out.schema)) out = STEPS[out.schema](out);
  return out;
}
