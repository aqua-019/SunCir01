// Step 14: the look. Schema 3's theme ({ id, motion, water, sound }), its upgrade from schemas 1 and 2 and its checks;
// then what the renderer draws for each set and each switch. From step 28 (schema 6) the id is one of the four colour
// sets, Dusk first and the default: step 14's three Start Line themes become Dusk and High contrast stays, every schema
// from 1 to 5 comes up through 6, and the five word changes come with it. Step 37 (schema 7): the words 0.6 left out.
// Step 39 (schema 8): the social links and the sponsors (their own tests: site-social.test.js and site-sponsors.test.js).
// Step 40 (schema 9): the flyers' six words (flyers.test.js).
// Step 41 (schema 10): the podcast (site-podcast.test.js). Step 43 (schema 11): the design notes go (site-notes.test.js).
// Pure: no database, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, lookOf, switchBlocks } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';
import { defaultDocument } from '../lib/site/default.js';
import { upgrade, WORDS_15, WORDS_25, WORDS_28, WORDS_28_GONE, WORDS_37, WORDS_37_GONE, SPOTS_BEFORE_37, WORDS_39, WORDS_40, WORDS_41, THEME_TO_SET, OLD_SPONSORS_PAGE } from '../lib/site/upgrade.js';
import { validate } from '../lib/site/schema.js';
import { THEMES, SWITCHES, THEME_DEFAULT, SCHEMA, WORDS, specJson } from '../lib/site/spec.js';
import { DEFAULT_WORDS } from '../lib/site/default.js';
import { THEME_LIST } from '../lib/site/themes.js';
import { arrangedDocument } from './fixtures/arranged.js';

const templates = loadTemplates();
const PAGES = ['home', 'gallery', 'pay'];
const draw = (doc, page = 'home') => render(doc, page, { templates, today: '2026-12-12' });
const clone = (v) => JSON.parse(JSON.stringify(v));
const V1 = JSON.parse(readFileSync(new URL('./fixtures/site-v1.json', import.meta.url), 'utf8'));
const IDS = {
  photos: ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'],
  video: '55555555-5555-4555-8555-555555555555',
};
function look(change) {
  const d = defaultDocument();
  Object.assign(d.theme, change);
  return d;
}
// Dusk's theme-color, the ground of the default page; the home page's is the evening's first stop (step 46).
const DUSK_GROUND = '#0F1423';
const barOf = (theme, page) => (page === 'home' ? theme.evening : theme.theme_color);
// A version saved under step 40: schema 9, without the Podcast section, its words and its links, and with the footer's
// link to the old site's page.
function asSchema9(doc) {
  const out = { ...clone(doc), schema: 9 };
  for (const k of WORDS_41) delete out.words[k];
  delete out.lists.podcast;
  out.sections = out.sections.filter((s) => s.type !== 'podcast');
  for (const l of out.footer.columns.flatMap((c) => c.links)) if (l.id === 'podcast') l.target = 'https://sunset-circuit.com/podcast';
  return out;
}
// A version saved under step 39: schema 8, without step 40's words.
function asSchema8(doc) {
  const out = { ...asSchema9(doc), schema: 8 };
  for (const k of WORDS_40) delete out.words[k];
  return out;
}
// A version saved under step 37 or 38: schema 7, without step 39's lists and words.
function asSchema7(doc) {
  const out = { ...asSchema8(doc), schema: 7 };
  for (const k of WORDS_39) delete out.words[k];
  delete out.lists.social;
  // each Sponsors section held its own list, and the footer's link went to the old site's page
  for (const s of out.sections.filter((x) => x.type === 'sponsors')) {
    const { which, ...content } = s.content;
    s.content = { ...content, sponsors: out.lists.sponsors.map(({ tier, from, to, ...sp }) => sp) };
  }
  delete out.lists.sponsors;
  for (const l of out.footer.columns.flatMap((c) => c.links)) if (l.id === 'sponsors') l.target = OLD_SPONSORS_PAGE;
  return out;
}
// A version saved under step 28 to 36: schema 6, without step 37's five words, with the New tag's word and 0.6's words
// for the spots on an event card.
function asSchema6(doc) {
  const out = { ...asSchema7(doc), schema: 6 };
  for (const k of WORDS_37) delete out.words[k];
  out.words['events.card.new'] = 'New';
  out.words['events.card.spots_left'] = SPOTS_BEFORE_37;
  return out;
}
// A version saved under step 25 to 27: schema 5, a step 14 theme, the hero card's own Register words and none of step
// 28's four.
function asSchema5(doc, id = 'start-line') {
  const out = { ...asSchema6(doc), schema: 5, theme: { ...doc.theme, id } };
  for (const k of WORDS_28) delete out.words[k];
  out.words['hero.board.register'] = 'Register now';
  return out;
}
// Under step 15 to 24: schema 4, without the waitlist's words.
function asSchema4(doc, id) {
  const out = { ...asSchema5(doc, id), schema: 4 };
  for (const k of WORDS_25) delete out.words[k];
  return out;
}
// Under step 14: schema 3, without the forms and step 15's words.
function asSchema3(doc, id) {
  const out = { ...asSchema4(doc, id), schema: 3 };
  delete out.forms;
  for (const k of WORDS_15) delete out.words[k];
  return out;
}
// A version saved under step 13: schema 2, the theme a string.
function asSchema2(doc, id = 'start-line') {
  return { ...asSchema3(doc, id), schema: 2, theme: id };
}
function codes(doc) {
  return validate(doc).errors.map((e) => `${e.path} ${e.code}`);
}
function head(html) {
  return html.slice(0, html.indexOf('</head>'));
}

/* ---------- schema 3 ---------- */

test('the spec: four colour sets, three switches, Dusk with every switch on by default', () => {
  assert.deepEqual(THEMES, ['dusk', 'graphite', 'sunrise', 'high-contrast']);
  assert.deepEqual(SWITCHES.map((w) => w.id), ['motion', 'water', 'sound']);
  assert.deepEqual({ ...THEME_DEFAULT }, { id: 'dusk', motion: true, water: true, sound: true });
  assert.equal(SCHEMA, 11);
  assert.deepEqual(defaultDocument().theme, { id: 'dusk', motion: true, water: true, sound: true });
  assert.equal(defaultDocument().schema, 11);
  const spec = specJson();
  assert.equal(spec.schema, 11);
  assert.deepEqual(spec.themes.map((t) => t.name), ['Dusk', 'Graphite', 'Sunrise', 'High contrast']);
  assert.deepEqual(spec.themes.map((t) => t.id), THEMES);
  assert.ok(spec.themes.every((t) => t.name && t.line && t.swatches.length === 5));
  assert.deepEqual(spec.switches.map((w) => w.line), [
    'Off: nothing moves or fades in, for everyone.',
    'Off: the top shows a still painted sunset, and no particles are behind the pages. Lighter on phones.',
    'Off: the sound player is not shown, and no sound can start.',
  ]);
});

test('a schema 2 document (any step 13 version) upgrades to Dusk with every switch on, and draws as the default', () => {
  const two = asSchema2(defaultDocument());
  const up = upgrade(two);
  assert.equal(up.schema, 11);
  assert.deepEqual(up.theme, { id: 'dusk', motion: true, water: true, sound: true });
  assert.equal(two.theme, 'start-line', 'the upgrade leaves its argument alone');
  assert.deepEqual(up, defaultDocument());
  const arranged = arrangedDocument({ ...IDS, banner: true });
  for (const page of PAGES) {
    assert.equal(draw(asSchema2(defaultDocument()), page), draw(defaultDocument(), page), page);
    assert.equal(draw(asSchema2(arranged), page), draw(arranged, page), 'arranged ' + page);
  }
});

test('production\'s version 1 (schema 1) comes up through every step, in Dusk, and draws exactly as the default', () => {
  const up = upgrade(clone(V1));
  assert.equal(up.schema, 11);
  assert.deepEqual(up.theme, { id: 'dusk', motion: true, water: true, sound: true });
  assert.equal(up.words['hero.board.see'], 'See the board');
  assert.ok(!('hero.board.register' in up.words), 'the card\'s own Register words are gone');
  assert.equal(validate(up).ok, true);
  for (const page of PAGES) {
    const html = draw(clone(V1), page);
    assert.equal(html, draw(defaultDocument(), page), page);
    assert.match(html, new RegExp(`<meta name="theme-color" content="${barOf(THEME_LIST[0], page)}">`), page);
    assert.doesNotMatch(html, /\/themes\//, page);
  }
});

/* ---------- schema 6 (step 28) ---------- */

test('every schema from 2 to 9 comes up to the default document, and draws as it', () => {
  const def = defaultDocument();
  for (const [n, down] of [[2, asSchema2], [3, asSchema3], [4, asSchema4], [5, asSchema5], [6, asSchema6], [7, asSchema7], [8, asSchema8], [9, asSchema9]]) {
    const old = down(def);
    assert.equal(old.schema, n);
    assert.equal(validate(old).ok, false, `schema ${n} is not the current schema`);
    const up = upgrade(old);
    assert.equal(up.schema, 11, `schema ${n}`);
    assert.deepEqual(up, def, `schema ${n}`);
    assert.equal(validate(up).ok, true, `schema ${n}`);
    for (const page of PAGES) assert.equal(draw(old, page), draw(def, page), `schema ${n} ${page}`);
  }
});

test('schema 6: Start Line, Blue Hour and Low Tide become Dusk, High contrast stays, and the switches are kept', () => {
  assert.deepEqual({ ...THEME_TO_SET }, { 'start-line': 'dusk', 'blue-hour': 'dusk', 'low-tide': 'dusk', 'high-contrast': 'high-contrast' });
  for (const [from, to] of Object.entries(THEME_TO_SET)) {
    for (const [n, down] of [[2, asSchema2], [3, asSchema3], [5, asSchema5]]) {
      const old = down(defaultDocument(), from);
      if (n > 2) old.theme = { id: from, motion: false, water: true, sound: false };
      const up = upgrade(old);
      assert.equal(up.theme.id, to, `${from} from schema ${n}`);
      assert.deepEqual(up.theme, n > 2 ? { id: to, motion: false, water: true, sound: false } : { id: to, motion: true, water: true, sound: true }, `${from} from schema ${n}`);
      assert.equal(validate(up).ok, true, `${from} from schema ${n}`);
    }
  }
  // an id that was never a theme is left for the check to refuse
  const odd = asSchema5(defaultDocument(), 'neon');
  assert.equal(upgrade(odd).theme.id, 'neon');
  assert.deepEqual(codes(upgrade(odd)), ['/theme/id bad_theme']);
  // a schema 6 document keeps its set
  for (const id of THEMES) assert.equal(upgrade(asSchema6(look({ id }))).theme.id, id);
});

test('schema 6: the five word changes, and a schema 5 document\'s own words are kept', () => {
  assert.deepEqual(WORDS_28, ['header.menu', 'header.menu.close', 'hero.board.see', 'footer.top']);
  assert.deepEqual(WORDS_28_GONE, ['hero.board.register']);
  const want = { 'header.menu': 'Menu', 'header.menu.close': 'Close the menu', 'hero.board.see': 'See the board', 'footer.top': 'Back to the start line' };
  for (const [k, text] of Object.entries(want)) {
    assert.ok(WORDS[k], `${k} is in the spec`);
    assert.equal(DEFAULT_WORDS[k], text, k);
    assert.equal(defaultDocument().words[k], text, k);
  }
  assert.equal(WORDS['header.menu'].at, 'home/header');
  assert.equal(WORDS['header.menu.close'].kind, 'label');
  assert.equal(WORDS['hero.board.see'].at, 'home/hero');
  assert.equal(WORDS['footer.top'].at, 'home/footer');
  assert.ok(!('hero.board.register' in WORDS), 'the card\'s own Register is gone from the spec');
  assert.ok(!('hero.board.register' in DEFAULT_WORDS));
  // a schema 5 document's edited words stay; a word it already has under a step 28 key is not replaced
  const five = asSchema5(defaultDocument());
  five.words['hero.board.register'] = 'Sign up now';
  five.words['hero.title'] = 'Our own title';
  five.words['footer.top'] = 'Up';
  const up = upgrade(five);
  assert.equal(up.words['hero.title'], 'Our own title');
  assert.equal(up.words['footer.top'], 'Up');
  assert.equal(up.words['header.menu'], 'Menu');
  assert.ok(!('hero.board.register' in up.words));
  assert.equal(validate(up).ok, true);
  // a current document that still names the removed word is refused
  const stale = defaultDocument(); stale.words['hero.board.register'] = 'Register now';
  assert.ok(codes(stale).some((c) => c.startsWith('/words/hero.board.register ')), 'the removed word is not a word');
});

/* ---------- schema 7 (step 37) ---------- */

test('schema 7: the words 0.6 left out are added at their defaults, the New tag\'s word goes, and the team\'s own are kept', () => {
  assert.deepEqual(WORDS_37, ['hero.board.days', 'hero.board.hours', 'hero.board.minutes', 'hero.board.seconds', 'reel.drone.soon']);
  assert.deepEqual(WORDS_37_GONE, ['events.card.new']);
  assert.deepEqual(WORDS_37.map((k) => DEFAULT_WORDS[k]), ['days', 'hrs', 'min', 'sec', 'Soon']);
  assert.equal(DEFAULT_WORDS['events.card.spots_left'], '{n} of {total} left');
  for (const k of WORDS_37) assert.ok(WORDS[k], `${k} is in the spec`);
  assert.ok(!('events.card.new' in WORDS) && !('events.card.new' in DEFAULT_WORDS), 'the New tag\'s word is gone');
  // a schema 6 document as step 28 to 36 saved it: 0.6's own default for the spots becomes the new one
  const six = asSchema6(defaultDocument());
  const up = upgrade(six);
  for (const k of WORDS_37) assert.equal(up.words[k], DEFAULT_WORDS[k], k);
  assert.equal(up.words['events.card.spots_left'], '{n} of {total} left');
  assert.ok(!('events.card.new' in up.words));
  assert.equal(validate(up).ok, true);
  assert.equal(six.schema, 6, 'the upgrade leaves its argument alone');
  // the team's own words stay, for the spots too, whether or not they name the total
  const own = asSchema6(defaultDocument());
  Object.assign(own.words, { 'hero.title': 'Our own title', 'events.card.spots_left': 'Only {n} left', 'events.card.new': 'Fresh', 'reel.drone.soon': 'Coming' });
  const kept = upgrade(own);
  assert.equal(kept.words['hero.title'], 'Our own title');
  assert.equal(kept.words['events.card.spots_left'], 'Only {n} left');
  assert.equal(kept.words['reel.drone.soon'], 'Coming');
  assert.ok(!('events.card.new' in kept.words));
  assert.equal(validate(kept).ok, true);
  // once saved as schema 7, the old words are the team's to type again
  const back = defaultDocument(); back.words['events.card.spots_left'] = SPOTS_BEFORE_37;
  assert.equal(upgrade(back).words['events.card.spots_left'], SPOTS_BEFORE_37);
  assert.equal(validate(back).ok, true);
  const stale = defaultDocument(); stale.words['events.card.new'] = 'New';
  assert.ok(codes(stale).some((c) => c.startsWith('/words/events.card.new ')), 'the removed word is not a word');
});

test('schema 7: the units stand under the countdown\'s wells, hidden from screen readers with them, and Soon beside the drone line\'s title', () => {
  const doc = defaultDocument();
  Object.assign(doc.words, { 'hero.board.days': 'd', 'reel.drone.soon': 'Next month' });
  const html = draw(doc);
  const wells = html.slice(html.indexOf('<span class="b-wells"'), html.indexOf('<span class="b-days"'));
  assert.match(wells, /^<span class="b-wells" data-sc-count aria-hidden="true">/);
  assert.deepEqual([...wells.matchAll(/<b class="num">–<\/b><small>([^<]*)<\/small>/g)].map((m) => m[1]), ['d', 'hrs', 'min', 'sec']);
  for (const page of [html, draw(look({ sound: false }))]) assert.equal(page.split('<p class="slot lk-well" data-sc="drone"><span class="slot-h"><b>Drone footage slot</b><span class="lk-word">').length, 2);
  assert.ok(html.includes('<span class="lk-word">Next month</span></span>'));
});

test('step 29 draws three of the four new words as controls, and step 30 the fourth, Back to the start line', () => {
  const doc = defaultDocument();
  doc.nav.register = 'Sign up';
  const html = draw(doc);
  // The phone menu: its button in the dock and its close button in the curtain, each named by its word.
  const top = html.slice(html.indexOf('<header class="top">'), html.indexOf('</header>'));
  assert.match(top, /<button type="button" class="lk-icon sc-menu-btn" aria-label="Menu" aria-expanded="false" aria-controls="sc-menu">/);
  assert.match(top, /<dialog class="sc-menu lk-curtain" id="sc-menu" aria-label="Menu"[^>]*>/);
  assert.match(top, /<button type="button" class="lk-icon sc-menu-x" aria-label="Close the menu" data-sc-menu-close>/);
  // See the board: the hero card's Clear glass link to the board.
  assert.match(html, /<a class="lk-btn lk-clear" href="#board">See the board<\/a>/);
  for (const text of ['Menu', 'Close the menu', 'See the board']) assert.doesNotMatch(html, new RegExp(`<span hidden>${text}</span>`), text);
  // One Register in the dock (the header's word) and one in the bar; the card has none.
  assert.match(top, /<button class="lk-btn lk-sun lk-40 sc-reg" data-sc-open="reg" data-ev="dec19" data-sc-feat>Sign up<\/button>/);
  assert.equal(html.split('>Sign up</button>').length, 2, 'the header\'s Register once, in the dock');
  const foot = html.slice(html.indexOf('<footer class="foot lk-eve"'), html.indexOf('</footer>'));
  // Back to the start line (step 30): a Start-line cut button to the top of the page, after the small print.
  assert.match(foot, /<small>[^<]*<\/small><a class="lk-btn lk-cut lk-40 foot-top" href="#top">Back to the start line<svg aria-hidden="true"/);
  for (const text of ['Back to the start line']) assert.doesNotMatch(html, new RegExp(`<span hidden>${text}</span>`), text);
  for (const page of ['gallery', 'pay']) assert.doesNotMatch(draw(doc, page), /<span hidden>/, page);
});

test('the check: a known colour set, each switch on or off, nothing else', () => {
  for (const id of THEMES) assert.equal(validate(look({ id })).ok, true, id);
  assert.equal(validate(look({ motion: false, water: false, sound: false })).ok, true);
  assert.deepEqual(codes(look({ id: 'neon' })), ['/theme/id bad_theme']);
  for (const id of ['start-line', 'blue-hour', 'low-tide']) assert.deepEqual(codes(look({ id })), ['/theme/id bad_theme'], `${id} is not a set in schema 6`);
  assert.match(validate(look({ id: 'start-line' })).errors[0].message, /dusk, graphite, sunrise, high-contrast/);
  assert.deepEqual(codes(look({ water: 'off' })), ['/theme/water bad_switch']);
  assert.deepEqual(codes(look({ motion: 0, sound: null })), ['/theme/motion bad_switch', '/theme/sound bad_switch']);
  assert.deepEqual(codes(look({ colour: '#fff' })), ['/theme/colour unknown_key']);
  const missing = defaultDocument(); delete missing.theme.sound;
  assert.deepEqual(codes(missing), ['/theme/sound missing_key']);
  const str = defaultDocument(); str.theme = 'dusk';
  assert.deepEqual(codes(str), ['/theme not_object']);
});

test('lookOf reads the switches as on unless false, and an unknown set as Dusk', () => {
  assert.deepEqual(lookOf(defaultDocument()), { id: 'dusk', motion: true, water: true, sound: true });
  assert.deepEqual(lookOf({ theme: { id: 'sunrise', water: false } }), { id: 'sunrise', motion: true, water: false, sound: true });
  assert.deepEqual(lookOf({ theme: { id: 'neon' } }).id, 'dusk');
  assert.deepEqual(lookOf({ theme: { id: 'start-line' } }).id, 'dusk', 'a step 14 id the upgrade did not see');
  assert.deepEqual(lookOf({}), { id: 'dusk', motion: true, water: true, sound: true });
});

test('switch blocks: kept while on, left out while off, negated blocks the other way, markers never drawn', () => {
  const tpl = 'a\n<!--sc:water-->\nW\n<!--/sc:water-->\nb\n<!--sc:!sound-->\nS\n<!--/sc:!sound-->\nc\n';
  assert.equal(switchBlocks(tpl, { water: true, sound: true }), 'a\nW\nb\nc\n');
  assert.equal(switchBlocks(tpl, { water: false, sound: false }), 'a\nb\nS\nc\n');
  for (const [name, tpl2] of Object.entries({ home: templates.home, ...templates.sections })) {
    for (const on of [true, false]) {
      assert.doesNotMatch(switchBlocks(tpl2, { motion: on, water: on, sound: on }), /<!--\/?sc:/, name);
    }
  }
});

/* ---------- colour sets ---------- */

test('Dusk links no stylesheet, and its theme-color is its ground', () => {
  assert.equal(THEME_LIST[0].id, 'dusk');
  assert.equal(THEME_LIST[0].stylesheet, null);
  assert.equal(THEME_LIST[0].theme_color, DUSK_GROUND);
  for (const page of PAGES) {
    const html = draw(defaultDocument(), page);
    assert.doesNotMatch(html, /\/themes\//, page);
    assert.match(html, new RegExp(`<meta name="theme-color" content="${barOf(THEME_LIST[0], page)}">`), page);
    assert.equal(html.split('name="theme-color"').length, 2, `${page}: one theme-color`);
    assert.doesNotMatch(html, /data-motion/, page);
  }
});

for (const theme of THEME_LIST.filter((t) => t.stylesheet)) {
  test(`${theme.id}: its stylesheet is the last thing in <head> on all three pages, with its theme-color`, () => {
    for (const page of PAGES) {
      const html = draw(look({ id: theme.id }), page);
      const h = head(html);
      assert.ok(h.trimEnd().endsWith(`<link rel="stylesheet" href="${theme.stylesheet}">`), `${page}: the theme is last in <head>`);
      assert.equal(h.split('/themes/').length, 2, `${page}: one theme link`);
      assert.match(h, new RegExp(`<meta name="theme-color" content="${barOf(theme, page)}">`), page);
      // nothing else changes: the same page as Dusk's, apart from the link and the colour
      const base = draw(defaultDocument(), page);
      assert.equal(html.replace(`<link rel="stylesheet" href="${theme.stylesheet}">\n`, '').replace(`content="${barOf(theme, page)}"`, `content="${barOf(THEME_LIST[0], page)}"`), base, page);
    }
  });
}

/* ---------- switches ---------- */

test('Motion off: data-motion="off" on <html> on all three pages, and nothing else', () => {
  for (const page of PAGES) {
    const html = draw(look({ motion: false }), page);
    assert.match(html, /^<!DOCTYPE html>\n<html lang="en" data-motion="off">\n/, page);
    assert.equal(html.replace(' data-motion="off"', ''), draw(defaultDocument(), page), page);
  }
});

test('Particle water off: no canvas, no particle meter and no shore.js; the painted sky, sun and sea stay', () => {
  const on = draw(defaultDocument());
  assert.match(on, /<canvas id="sea"/);
  assert.match(on, /id="meter"/);
  assert.match(on, /<script defer src="shore.js"><\/script>/);
  const html = draw(look({ water: false }));
  for (const gone of [/<canvas/, /id="meter"/, /shore\.js/, /SCShore/, /data-shore/]) assert.doesNotMatch(html, gone);
  assert.match(html, /<div class="sea-mask" aria-hidden="true"><\/div><div class="sun" aria-hidden="true"><\/div>/);
  assert.match(html, /<h1>/);
  assert.match(html, /<script defer src="home.js"><\/script>/, 'the page script still runs (public/home.js starts the water only with shore.js)');
  // Step 45: the particles are behind the gallery and the pay page too, and data-water takes the still picture away.
  assert.match(html, /^<!DOCTYPE html>\n<html lang="en" data-water="off">\n/);
  assert.doesNotMatch(on, /data-water/);
  for (const page of ['gallery', 'pay']) {
    const tag = '<script defer src="/shore.js"></script>\n', full = draw(defaultDocument(), page);
    assert.ok(full.includes(tag), page);
    assert.equal(draw(look({ water: false }), page).replace(' data-water="off"', ''), full.replace(tag, ''), page);
  }
  // the words stay in the document
  const doc = look({ water: false });
  assert.equal(validate(doc).ok, true);
  assert.ok(doc.words['hero.meter.pause']);
});

test('Sound off: the reel\'s sound player is not drawn; the drone line stays, under the video', () => {
  const doc = look({ sound: false });
  const html = draw(doc);
  for (const gone of [/data-sc-sound/, /wavebars/, /data-sc-vol/, /id="vol"/, /data-player/]) assert.doesNotMatch(html, gone);
  for (const key of ['reel.player.title', 'reel.player.text', 'reel.player.volume', 'reel.player.play']) {
    assert.ok(!html.includes('>' + doc.words[key] + '<'), key + ' is not shown');
    assert.ok(doc.words[key], key + ' stays in the document');
  }
  const reel = html.slice(html.indexOf('id="reel"'), html.indexOf('</section>', html.indexOf('id="reel"')));
  assert.match(reel, /<div class="watch-g one">\n   <div class="watch-v"><div data-sc="reel" data-rv><\/div>\n    <p class="slot lk-well" data-sc="drone"><span class="slot-h"><b>/);
  assert.match(html, /<link rel="stylesheet" href="sections.css">/, 'its one column is in sections.css');
  assert.equal(validate(doc).ok, true);
  for (const page of ['gallery', 'pay']) assert.equal(draw(doc, page), draw(defaultDocument(), page), page);
});

test('all three off, in every colour set: each leaves out its part, and the pages still draw', () => {
  for (const id of THEMES) {
    const doc = look({ id, motion: false, water: false, sound: false });
    assert.equal(validate(doc).ok, true, id);
    for (const page of PAGES) {
      const html = draw(doc, page);
      assert.match(html, /<html lang="en" data-motion="off" data-water="off">/, `${id} ${page}`);
      assert.doesNotMatch(html, /shore\.js|<canvas|data-sc-sound/, `${id} ${page}`);
    }
  }
});

test('the Editor\'s frame draws the switches too (marks and blocks together)', () => {
  const html = render(look({ water: false, sound: false }), 'home', { templates, today: '2026-12-12', preview: { frame: true } });
  assert.doesNotMatch(html, /<canvas|data-sc-sound|<!--sc:/);
  assert.match(html, /data-sc-key="reel\.drone\.title"/);
});
