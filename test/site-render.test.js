// lib/site/render.js: the pages drawn from the site document. The default document must draw 0.2's three pages
// (kept in test/fixtures/v0.2/) with only the changes listed here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, siteData, templateTags } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';
import { defaultDocument } from '../lib/site/default.js';
import { browserWords, browserLists, WORDS, LIBRARY } from '../lib/site/spec.js';

const T = loadTemplates();
const fixture = (page) => readFileSync(new URL(`./fixtures/v0.2/${page}.html`, import.meta.url), 'utf8');
// Whitespace between tags does not count.
const norm = (s) => s.replace(/>\s+</g, '><').trim();
// What the renderer adds to every page: the words block and site.js, before the page's first script.
const DATA_BLOCK = /<script type="application\/json" id="sc-site">[^<]*<\/script>\n<script src="\/?site\.js"><\/script>\n/;

// Step 12: every page names the version drawn, 0 for the default document, right before its description.
const VERSION_LINE = /<meta name="sc-version" content="0">\n/;

// Step 13: every page's head says how it looks when shared, from words it already had: og:type, og:site_name,
// og:title, og:description (when there is one), og:image (with a share picture) and twitter:card.
const SHARE_LINES = /(<meta property="og:(type|site_name|title|description|image)" content="[^"]*">\n|<meta name="twitter:card" content="summary(_large_image)?">\n)/g;

// Every way the drawn home page differs from 0.2's, each [0.2's text, the new text]. Nothing else may differ.
const HOME_CHANGES = [
  // The design catalogue's records are in the document's lists (catalogue), so records.js is gone.
  ['<script src="records.js"></script>\n', ''],
  // The offers are drawn by ui.js from the document's offers list, with "from $" from the document's words.
  [" document.getElementById('offers').innerHTML=SC.offers.map(function(o){return '<li><b>'+o.name+'</b><span>'+o.line+'</span><em class=\"num\">from $'+o.base.toLocaleString('en-US')+'</em></li>'}).join('');\n", ''],
  // The water starts only when the hero is on the page (a document can hide the hero).
  [" var sea=SCShore.mount(", " if(hero){var sea=SCShore.mount("],
  [" if(!sea.ok)meter.hidden=true;else paint=SCShore.meter(sea,meter);\n", " if(!sea.ok)meter.hidden=true;else paint=SCShore.meter(sea,meter);}\n"],
];

function expected(page) {
  let s = fixture(page);
  if (page === 'home') {
    for (const [from, to] of HOME_CHANGES) {
      assert.equal(s.split(from).length, 2, 'a listed change is not in 0.2 exactly once: ' + from.slice(0, 60));
      s = s.replace(from, to);
    }
  }
  return s;
}

for (const page of ['home', 'gallery', 'pay']) {
  test(`the default document draws 0.2's ${page} page`, () => {
    const html = render(defaultDocument(), page, { templates: T });
    assert.match(html, DATA_BLOCK);
    assert.equal(html.split('name="sc-version"').length, 2, 'the version line, once');
    assert.match(html, VERSION_LINE);
    assert.match(html, /<meta property="og:type" content="website">\n<meta property="og:site_name" content="Sunset Circuit">\n<meta property="og:title" content="[^"]+">\n/);
    assert.ok(html.includes('<meta name="twitter:card" content="summary">\n'));
    assert.equal(norm(html.replace(DATA_BLOCK, '').replace(VERSION_LINE, '').replace(SHARE_LINES, '')), norm(expected(page)));
  });
}

test('the words block sits right before the first page script, with site.js', () => {
  const home = render(defaultDocument(), 'home', { templates: T });
  assert.match(home, /<script src="site\.js"><\/script>\n<script src="data\.js"><\/script>/);
  const gallery = render(defaultDocument(), 'gallery', { templates: T });
  assert.match(gallery, /<script src="\/site\.js"><\/script>\n<script src="\/data\.js"><\/script>/);
  const pay = render(defaultDocument(), 'pay', { templates: T });
  assert.match(pay, /<script src="\/site\.js"><\/script>\n<script src="\/api\.js"><\/script>/);
  for (const html of [home, gallery, pay]) assert.equal(html.split('id="sc-site"').length, 2);
});

test('the words block holds only the words the page\'s scripts use, and the lists on the home page only', () => {
  const doc = defaultDocument();
  for (const page of ['home', 'gallery', 'pay']) {
    const html = render(doc, page, { templates: T });
    const json = /<script type="application\/json" id="sc-site">([^<]*)<\/script>/.exec(html)[1];
    const data = JSON.parse(json);
    assert.deepEqual(Object.keys(data.words).sort(), browserWords(page).sort(), page);
    assert.deepEqual(Object.keys(data.lists).sort(), browserLists(page).sort(), page);
    for (const k of Object.keys(data.words)) assert.equal(data.words[k], doc.words[k]);
  }
  assert.ok(browserWords('gallery').length < 20);
  assert.equal(browserLists('pay').length, 0);
});

test('no word can close the words block: < is written \\u003c and reads back as typed', () => {
  const doc = defaultDocument();
  doc.words['gallery.loading'] = '</script><script>alert(1)</script>';
  doc.words['gallery.rest'] = 'a b';
  const html = render(doc, 'gallery', { templates: T });
  const json = /<script type="application\/json" id="sc-site">([^<]*)<\/script>/.exec(html)[1];
  assert.ok(!json.includes('<'));
  assert.equal(JSON.parse(json).words['gallery.loading'], '</script><script>alert(1)</script>');
  assert.equal(JSON.parse(json).words['gallery.rest'], 'a b');
  assert.equal(siteData(doc, 'gallery'), json);
});

test('each word is escaped for where it lands: text, attributes and rich text', () => {
  const doc = defaultDocument();
  doc.words['hero.kicker'] = '<b>Bold</b> & "quoted"';
  doc.words['events.side.photo.alt'] = '"onmouseover=alert(1) x="';
  doc.words['intro.big'] = '**Kept** <script>alert(1)</script> [link](#faq)';
  doc.words['site.name'] = '<i>SC</i>';
  const html = render(doc, 'home', { templates: T });
  assert.ok(html.includes('<p class="eyebrow">&lt;b&gt;Bold&lt;/b&gt; &amp; "quoted"</p>'));
  assert.ok(html.includes('alt="&quot;onmouseover=alert(1) x=&quot;"'));
  assert.ok(html.includes('<b>Kept</b> &lt;script&gt;alert(1)&lt;/script&gt; <a class="lnk in" href="#faq">link</a>'));
  assert.ok(!html.includes('<script>alert(1)'));
  assert.ok(html.includes('&lt;i&gt;SC&lt;/i&gt;</a>'));
});

test('the head: title, description, robots on the home page only, and the share image when there is one', () => {
  const doc = defaultDocument();
  doc.meta.pages.home.title = 'A & B';
  doc.meta.pages.home.description = 'Say "hi"';
  let html = render(doc, 'home', { templates: T, shareImage: 'https://abc.public.blob.vercel-storage.com/media/site/x.jpg' });
  assert.ok(html.includes('<title>A &amp; B</title>'));
  assert.ok(html.includes('<meta name="description" content="Say &quot;hi&quot;">'));
  assert.ok(html.includes('<meta name="robots" content="noindex, nofollow">'));
  assert.ok(html.includes('<meta property="og:image" content="https://abc.public.blob.vercel-storage.com/media/site/x.jpg">'));
  doc.meta.robots = '';
  doc.meta.pages.home.description = '';
  html = render(doc, 'home', { templates: T, shareImage: 'javascript:alert(1)' });
  assert.ok(!html.includes('name="robots"'));
  assert.ok(!html.includes('name="description"'));
  assert.ok(!html.includes('og:image'));
  // the gallery never had a robots line; the pay page keeps its own, whatever the document says
  assert.ok(!render(doc, 'gallery', { templates: T }).includes('name="robots"'));
  assert.ok(render(doc, 'pay', { templates: T }).includes('<meta name="robots" content="noindex, nofollow">'));
});

test('sections follow the document: its order, hidden ones left out', () => {
  const doc = defaultDocument();
  doc.sections = [doc.sections[0], doc.sections[9], ...doc.sections.slice(1, 9)];
  doc.sections.find((s) => s.type === 'reel').show = 'none';
  const html = render(doc, 'home', { templates: T });
  assert.ok(html.indexOf('id="faq"') < html.indexOf('class="sec intro"'));
  assert.ok(html.indexOf('class="hero"') < html.indexOf('id="faq"'));
  assert.ok(!html.includes('id="reel"'));
  assert.ok(html.includes('id="board"'));
});

test('nav and footer links: a link for a target, a button for a window, unsafe targets never drawn', () => {
  const doc = defaultDocument();
  doc.nav.links = [{ id: 'a', label: 'Photos', target: '/gallery' }, { id: 'b', label: 'Ask', target: 'window:contact' }, { id: 'c', label: 'X', target: 'javascript:alert(1)' }];
  doc.nav.register = 'Sign up';
  doc.footer.columns = [{ id: 'x', title: 'Mine', links: [{ id: 'p', label: 'Pod <cast>', target: 'https://sunset-circuit.com/podcast' }] }];
  const html = render(doc, 'home', { templates: T });
  assert.ok(html.includes('<nav aria-label="Sections"><a href="/gallery">Photos</a><button type="button" data-sc-open="contact">Ask</button><a href="#">X</a></nav>'));
  assert.ok(html.includes('data-per="VLAW-154">Sign up</button>'));
  assert.ok(html.includes('<div><h3>Mine</h3><a href="https://sunset-circuit.com/podcast">Pod &lt;cast&gt;</a></div>'));
  assert.ok(!html.includes('<h3>Walkthrough</h3>'));
});

test('words with placeholders show the starting values 0.2 showed before its script ran', () => {
  const doc = defaultDocument();
  doc.lists.prize.amount = 2500;
  doc.lists.circuit.minutes = 90;
  const html = render(doc, 'home', { templates: T });
  assert.ok(html.includes('The prize is a flat <span data-sc-bind="prize">$2,500</span>.'));
  assert.ok(html.includes('<dd class="num" data-sc-bind="prize">$2,500</dd>'));
  assert.ok(html.includes('Every booking is one 90-minute Circuit.'));
});

test('an unknown page is refused; every template tag names a word in the spec or a slot the renderer fills', () => {
  assert.throws(() => render(defaultDocument(), 'admin', { templates: T }), /page_unknown/);
  const all = [T.home, T.gallery, T.pay, T.header, T.footer, ...Object.values(T.sections)];
  const slots = new Set(['robots', 'description', 'share', 'site_data', 'nav', 'header', 'footer_columns', 'footer', 'sections', 'banner', 'styles',
    'photo', 'photos', 'video', 'button', 'sponsors', 'numbers']);
  const values = new Set(['title', 'register', 'prize', 'id']);
  for (const [type, tpl] of Object.entries(T.sections)) {
    if (!LIBRARY[type]) continue;
    // a library template's own words are its type's fields, and its root carries the section's id
    assert.match(tpl, /^<section class="[^"]*\blib\b[^"]*" id="\{\{v id\}\}">/, type);
    for (const { kind, name } of templateTags(tpl)) {
      if (kind !== 'x' && kind !== 'v') assert.ok(LIBRARY[type].fields[name.slice(2)] && name.startsWith('c.'), type + ' ' + name);
      if (kind === 'r') assert.equal(LIBRARY[type].fields[name.slice(2)].kind, 'rich', type + ' ' + name);
    }
  }
  for (const tpl of all) {
    for (const { kind, name } of templateTags(tpl)) {
      if (kind === 'x') assert.ok(slots.has(name), name);
      else if (kind === 'v') assert.ok(values.has(name), name);
      else if (name.startsWith('c.')) continue;
      else {
        assert.ok(WORDS[name], 'template word not in the spec: ' + name);
        if (kind === 'r') assert.equal(WORDS[name].kind, 'rich', name);
        if (kind === 'a') assert.notEqual(WORDS[name].kind, 'rich', name);
      }
    }
    // no stray braces left: every {{ is a tag
    assert.equal(tpl.split('{{').length - 1, templateTags(tpl).length);
  }
});

test('the templates are outside public/, so they are never served as files', () => {
  assert.ok(!new URL('../site/templates/', import.meta.url).pathname.includes('/public/'));
});
