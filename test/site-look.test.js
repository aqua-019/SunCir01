// Step 14: the look. Schema 3's theme ({ id, motion, water, sound }), its upgrade from schemas 1 and 2 and its checks;
// then what the renderer draws for each theme and each switch. Start Line with every switch on draws exactly as
// before. Pure: no database, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, lookOf, switchBlocks } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';
import { defaultDocument } from '../lib/site/default.js';
import { upgrade } from '../lib/site/upgrade.js';
import { validate } from '../lib/site/schema.js';
import { THEMES, SWITCHES, THEME_DEFAULT, specJson } from '../lib/site/spec.js';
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
// A version saved under step 13: schema 2, the theme a string.
function asSchema2(doc) {
  return { ...clone(doc), schema: 2, theme: 'start-line' };
}
function codes(doc) {
  return validate(doc).errors.map((e) => `${e.path} ${e.code}`);
}
function head(html) {
  return html.slice(0, html.indexOf('</head>'));
}

/* ---------- schema 3 ---------- */

test('the spec: four themes, three switches, Start Line with every switch on by default', () => {
  assert.deepEqual(THEMES, ['start-line', 'blue-hour', 'low-tide', 'high-contrast']);
  assert.deepEqual(SWITCHES.map((w) => w.id), ['motion', 'water', 'sound']);
  assert.deepEqual({ ...THEME_DEFAULT }, { id: 'start-line', motion: true, water: true, sound: true });
  const spec = specJson();
  assert.equal(spec.schema, 5);
  assert.deepEqual(spec.themes.map((t) => t.id), THEMES);
  assert.ok(spec.themes.every((t) => t.name && t.line && t.swatches.length === 5));
  assert.deepEqual(spec.switches.map((w) => w.line), [
    'Off: nothing moves or fades in, for everyone.',
    'Off: the top shows a still painted sunset. Lighter on phones.',
    'Off: the sound player is not shown, and no sound can start.',
  ]);
});

test('a schema 2 document (any step 13 version) upgrades to Start Line with every switch on, and draws exactly as before', () => {
  const two = asSchema2(defaultDocument());
  const up = upgrade(two);
  assert.equal(up.schema, 5);
  assert.deepEqual(up.theme, { id: 'start-line', motion: true, water: true, sound: true });
  assert.equal(two.theme, 'start-line', 'the upgrade leaves its argument alone');
  assert.deepEqual(up, defaultDocument());
  const arranged = arrangedDocument({ ...IDS, banner: true });
  for (const page of PAGES) {
    assert.equal(draw(asSchema2(defaultDocument()), page), draw(defaultDocument(), page), page);
    assert.equal(draw(asSchema2(arranged), page), draw(arranged, page), 'arranged ' + page);
  }
});

test('production\'s version 1 (schema 1) comes up through every step and draws exactly as the default', () => {
  const up = upgrade(clone(V1));
  assert.equal(up.schema, 5);
  assert.deepEqual(up.theme, { id: 'start-line', motion: true, water: true, sound: true });
  assert.equal(validate(up).ok, true);
  for (const page of PAGES) assert.equal(draw(clone(V1), page), draw(defaultDocument(), page), page);
});

test('the check: a known theme, each switch on or off, nothing else', () => {
  for (const id of THEMES) assert.equal(validate(look({ id })).ok, true, id);
  assert.equal(validate(look({ motion: false, water: false, sound: false })).ok, true);
  assert.deepEqual(codes(look({ id: 'neon' })), ['/theme/id bad_theme']);
  assert.deepEqual(codes(look({ water: 'off' })), ['/theme/water bad_switch']);
  assert.deepEqual(codes(look({ motion: 0, sound: null })), ['/theme/motion bad_switch', '/theme/sound bad_switch']);
  assert.deepEqual(codes(look({ colour: '#fff' })), ['/theme/colour unknown_key']);
  const missing = defaultDocument(); delete missing.theme.sound;
  assert.deepEqual(codes(missing), ['/theme/sound missing_key']);
  const str = defaultDocument(); str.theme = 'start-line';
  assert.deepEqual(codes(str), ['/theme not_object']);
});

test('lookOf reads the switches as on unless false, and an unknown theme as Start Line', () => {
  assert.deepEqual(lookOf(defaultDocument()), { id: 'start-line', motion: true, water: true, sound: true });
  assert.deepEqual(lookOf({ theme: { id: 'low-tide', water: false } }), { id: 'low-tide', motion: true, water: false, sound: true });
  assert.deepEqual(lookOf({ theme: { id: 'neon' } }).id, 'start-line');
  assert.deepEqual(lookOf({}), { id: 'start-line', motion: true, water: true, sound: true });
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

/* ---------- themes ---------- */

test('Start Line links no theme and keeps its theme-color; every page draws as before', () => {
  for (const page of PAGES) {
    const html = draw(defaultDocument(), page);
    assert.doesNotMatch(html, /\/themes\//, page);
    assert.match(html, /<meta name="theme-color" content="#0E121B">/, page);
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
      assert.match(h, new RegExp(`<meta name="theme-color" content="${theme.theme_color}">`), page);
      // nothing else changes: the same page as Start Line's, apart from the link and the colour
      const base = draw(defaultDocument(), page);
      assert.equal(html.replace(`<link rel="stylesheet" href="${theme.stylesheet}">\n`, '').replace(theme.theme_color, '#0E121B'), base, page);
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
  for (const page of ['gallery', 'pay']) assert.equal(draw(look({ water: false }), page), draw(defaultDocument(), page), page);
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
  assert.match(reel, /<div class="watch-g one">\n   <div class="watch-v"><div data-sc="reel" data-rv><\/div>\n    <p class="slot" data-sc="drone"><b>/);
  assert.match(html, /<link rel="stylesheet" href="sections.css">/, 'its one column is in sections.css');
  assert.equal(validate(doc).ok, true);
  for (const page of ['gallery', 'pay']) assert.equal(draw(doc, page), draw(defaultDocument(), page), page);
});

test('all three off, in every theme: each leaves out its part, and the pages still draw', () => {
  for (const id of THEMES) {
    const doc = look({ id, motion: false, water: false, sound: false });
    assert.equal(validate(doc).ok, true, id);
    for (const page of PAGES) {
      const html = draw(doc, page);
      assert.match(html, /<html lang="en" data-motion="off">/, `${id} ${page}`);
      assert.doesNotMatch(html, /shore\.js|<canvas|data-sc-sound/, `${id} ${page}`);
    }
  }
});

test('the Editor\'s frame draws the switches too (marks and blocks together)', () => {
  const html = render(look({ water: false, sound: false }), 'home', { templates, today: '2026-12-12', preview: { frame: true } });
  assert.doesNotMatch(html, /<canvas|data-sc-sound|<!--sc:/);
  assert.match(html, /data-sc-key="reel\.drone\.title"/);
});
