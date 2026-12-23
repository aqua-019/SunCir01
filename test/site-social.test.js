// Step 39: the social links. The shared rule (public/shared/social.js: each network's own hosts, https only, no query
// and no fragment, and what a pasted address loses), the validator and the upgrade (schema 8), what the footer and the
// phone menu draw, the glyphs' file against the ones Simple Icons publishes, and Editor Mode's group. Pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as S from '../public/shared/social.js';
import { validate } from '../lib/site/schema.js';
import { upgrade, WORDS_39 } from '../lib/site/upgrade.js';
import { defaultDocument, DEFAULT_WORDS, DEFAULT_LISTS } from '../lib/site/default.js';
import { LISTS, WORDS, browserLists, specJson } from '../lib/site/spec.js';
import { render, socialOf } from '../lib/site/render.js';
import { loadTemplates } from '../lib/site/templates.js';
import { pageWindow } from './site-window.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));
const templates = loadTemplates();
const draw = (doc, o = {}) => render(doc, 'home', { templates, today: '2030-01-10', ...o });
const code = (network, url) => { const p = S.socialProblem(network, url); return p ? p.code : null; };
const FOUR = [
  ['facebook', "Sunset Circuit's Facebook group", 'https://www.facebook.com/share/g/1At6yXXW7L/'],
  ['meetup', "Sunset Circuit's Meetup group", 'https://www.meetup.com/sunset-circuit-bitcoin-dash-meetup-group/'],
  ['linktree', "All of Sunset Circuit's links, on Linktree", 'https://linktr.ee/SunsetCircuitFlorida'],
  ['instagram', 'Sunset Circuit on Instagram', 'https://www.instagram.com/sunsetcircuit'],
];

test('each network takes its own hosts and no other', () => {
  const hosts = {
    facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com'], meetup: ['meetup.com', 'www.meetup.com'], linktree: ['linktr.ee'],
    instagram: ['instagram.com', 'www.instagram.com'], youtube: ['youtube.com', 'www.youtube.com', 'youtu.be'],
  };
  assert.deepEqual(S.NETWORK_IDS, Object.keys(hosts));
  assert.deepEqual(plain(S.NETWORKS), Object.fromEntries(Object.entries(hosts).map(([k, v]) => [k, { name: S.NETWORKS[k].name, hosts: v }])));
  for (const [network, own] of Object.entries(hosts)) {
    for (const h of Object.values(hosts).flat()) {
      assert.equal(code(network, `https://${h}/us`), own.includes(h) ? null : 'wrong_host', `${network}: ${h}`);
      assert.equal(S.networkOf(`https://${h}/us`), Object.keys(hosts).find((k) => hosts[k].includes(h)), h);
    }
  }
  for (const near of ['https://facebook.com.evil.example/g', 'https://evilfacebook.com/g', 'https://l.facebook.com/g', 'https://www.linktr.ee/x', 'https://facebook.com@evil.example/g']) {
    for (const n of S.NETWORK_IDS) assert.ok(S.socialProblem(n, near), `${n}: ${near}`);
  }
  assert.match(S.socialProblem('facebook', 'https://www.instagram.com/us').message, /That address is on Instagram\. Choose Instagram as the network/);
  assert.match(S.socialProblem('meetup', 'https://example.com/').message, /A Meetup link is on meetup\.com or www\.meetup\.com\./);
  assert.equal(code('tiktok', 'https://www.tiktok.com/@us'), 'bad_network');
  assert.equal(S.networkOf('not an address'), null);
});

test('http, a query, a fragment, a name, a port and a stray character are refused', () => {
  assert.equal(code('facebook', 'http://www.facebook.com/us'), 'not_https');
  assert.equal(code('facebook', 'www.facebook.com/us'), 'not_https');
  assert.equal(code('facebook', 'javascript:alert(1)'), 'not_https');
  assert.equal(code('instagram', 'https://www.instagram.com/us?igsh=abc'), 'has_tracking');
  assert.equal(code('instagram', 'https://www.instagram.com/us?'), 'has_tracking');
  assert.equal(code('instagram', 'https://www.instagram.com/us#top'), 'has_tracking');
  assert.equal(code('facebook', 'https://me:pw@www.facebook.com/us'), 'bad_link');
  assert.equal(code('facebook', 'https://www.facebook.com:8443/us'), 'bad_link');
  assert.equal(code('facebook', 'https://www.facebook.com:443/us'), 'bad_link', 'the usual port too: an address is written one way');
  assert.equal(code('facebook', 'https://www.facebook.com/a b'), 'bad_link');
  assert.equal(code('facebook', 'https://www.facebook.com/"><script>'), 'bad_link');
  assert.equal(code('facebook', 'https://www.facebook.com/' + 'x'.repeat(300)), 'bad_link');
  assert.equal(code('facebook', ''), 'empty');
  assert.equal(code('facebook', null), 'empty');
});

test('a pasted address loses its query and its fragment, and says whether it did', () => {
  assert.deepEqual(S.cleanSocial(' https://www.instagram.com/us?igsh=abc&utm_source=qr#x \n'), { url: 'https://www.instagram.com/us', removed: true });
  assert.deepEqual(S.cleanSocial('https://linktr.ee/us#about'), { url: 'https://linktr.ee/us', removed: true });
  assert.deepEqual(S.cleanSocial('  https://linktr.ee/us '), { url: 'https://linktr.ee/us', removed: false }, 'spaces round it are not worth a word');
  assert.deepEqual(S.cleanSocial(null), { url: '', removed: false });
});

test('the default document has the four links, in order, and passes', () => {
  const doc = defaultDocument();
  assert.deepEqual(doc.lists.social.map((s) => [s.network, s.label, s.url]), FOUR);
  assert.equal(DEFAULT_WORDS['footer.social'], 'Find us');
  assert.equal(validate(doc).ok, true);
  assert.equal(LISTS.social.max, 8);
  assert.ok(!browserLists('home').includes('social'), 'drawn on the server: the page\'s own code is not sent them');
});

test('the validator: up to 8, a known network, a label, an address on its network; none is fine', () => {
  const errs = (change) => { const d = defaultDocument(); change(d.lists.social, d); return validate(d).errors.map((e) => `${e.path} ${e.code}`); };
  assert.deepEqual(errs((l) => { l.length = 0; }), []);
  assert.deepEqual(errs((l) => { for (let i = 0; i < 4; i++) l.push({ ...l[3], id: `more-${i}` }); }), []);
  assert.deepEqual(errs((l) => { for (let i = 0; i < 5; i++) l.push({ ...l[3], id: `more-${i}` }); }), ['/lists/social too_many']);
  assert.deepEqual(errs((l) => { l[0].network = 'tiktok'; }), ['/lists/social/0/network bad_choice'], 'said once, on the network');
  assert.deepEqual(errs((l) => { l[0].network = 'meetup'; }), ['/lists/social/0/url bad_link']);
  assert.deepEqual(errs((l) => { l[3].url += '?igsh=1'; }), ['/lists/social/3/url bad_link']);
  assert.deepEqual(errs((l) => { l[3].url = 'http://www.instagram.com/us'; }), ['/lists/social/3/url bad_link']);
  assert.deepEqual(errs((l) => { l[3].url = ''; }), ['/lists/social/3/url empty']);
  assert.deepEqual(errs((l) => { l[1].label = ''; }), ['/lists/social/1/label empty']);
  assert.deepEqual(errs((l) => { l[1].id = 'facebook'; }), ['/lists/social/1/id duplicate_id']);
  assert.deepEqual(errs((l) => { l[1].icon = 'x'; }), ['/lists/social/1/icon unknown_key']);
});

test('the upgrade adds the four where a document has no list, and keeps the team\'s own, an empty one too', () => {
  const seven = (change = () => {}) => {
    const d = { ...defaultDocument(), schema: 7 };
    for (const k of WORDS_39) delete d.words[k];
    delete d.lists.social;
    change(d);
    return d;
  };
  assert.ok(WORDS_39.includes('footer.social') && WORDS_39.every((k) => k in WORDS));
  const old = seven();
  const up = upgrade(old);
  assert.deepEqual(up, defaultDocument());
  assert.notEqual(up.lists.social, DEFAULT_LISTS.social, 'a copy, safe to change');
  assert.equal(old.schema, 7, 'the upgrade leaves its argument alone');
  assert.ok(!('social' in old.lists));
  const own = [{ id: 'yt', network: 'youtube', label: 'Our films', url: 'https://youtu.be/us' }];
  assert.deepEqual(upgrade(seven((d) => { d.lists.social = own; })).lists.social, own);
  assert.deepEqual(upgrade(seven((d) => { d.lists.social = []; })).lists.social, []);
  assert.equal(upgrade(seven((d) => { d.words['footer.social'] = 'Join us'; })).words['footer.social'], 'Join us');
});

test('the footer and the phone menu draw each link with its name, its address and its network\'s glyph', () => {
  const html = draw(defaultDocument());
  const foot = html.slice(html.indexOf('<footer class="foot lk-eve"')), menu = html.slice(html.indexOf('<dialog class="sc-menu lk-curtain"'), html.indexOf('</dialog>'));
  assert.match(foot, /<div class="foot-soc"><h3>Find us<\/h3><ul class="lk-iconlinks" role="list"><li>/);
  assert.match(menu, /<\/nav>\s*<ul class="lk-iconlinks sc-menu-soc" role="list" aria-label="Find us"><li>/, 'at the foot of the menu, under its links');
  for (const part of [foot, menu]) {
    const links = [...part.matchAll(/<a class="lk-icon lk-iconlink" href="([^"]+)" rel="noopener noreferrer" aria-label="([^"]+)"><svg aria-hidden="true" viewBox="0 0 24 24"><use href="\/look\/social\/icons\.svg#([a-z]+)"\/><\/svg><span class="lk-tip" aria-hidden="true">([^<]+)<\/span><\/a>/g)];
    assert.deepEqual(links.map((m) => [m[3], m[2].replace(/&#39;|&#x27;/g, "'"), m[1]]), FOUR);
    links.forEach((m) => assert.equal(m[4].replace(/&#39;|&#x27;/g, "'"), m[2].replace(/&#39;|&#x27;/g, "'"), 'the tooltip is the name'));
  }
  assert.doesNotMatch(html, /<!--\/?sc:/, 'no marker is drawn');
  for (const page of ['gallery', 'pay']) assert.doesNotMatch(render(defaultDocument(), page, { templates }), /lk-iconlink/, `${page} has no footer and no menu`);
});

test('with no link to show, the footer and the menu draw as they did: no heading, no list, no gap', () => {
  const none = defaultDocument(); none.lists.social = [];
  none.lists.podcast = []; // the Podcast section's links are the kit's too (step 41)
  const html = draw(none);
  assert.doesNotMatch(html.replace(/<style[\s\S]*?<\/style>/g, ''), /foot-soc|sc-menu-soc|lk-iconlink|lk-tip|icons\.svg|Find us/);
  assert.match(html, /<\/nav>\n  <\/div>\n <\/dialog>/);
  // a link the rule refuses (a document changed by hand) is left out, not drawn
  const bad = defaultDocument();
  bad.lists.social = [{ id: 'x', network: 'facebook', label: 'X', url: 'javascript:alert(1)' }, { id: 'y', network: 'facebook', label: ' ', url: 'https://facebook.com/y' }];
  assert.deepEqual(socialOf(bad), []);
  assert.doesNotMatch(draw(bad), /javascript:|foot-soc"/);
  // a label is text, wherever it goes
  const odd = defaultDocument(); odd.lists.social[0].label = 'Us "<b>here</b>"';
  assert.match(draw(odd), /aria-label="Us &quot;&lt;b&gt;here&lt;\/b&gt;&quot;"/);
});

test('in the Editor\'s frame the row and its heading open their own fields', () => {
  const html = draw(defaultDocument(), { preview: { frame: true } });
  assert.match(html, /<h3 data-sc-key="footer\.social" data-sc-whole>Find us<\/h3><ul class="lk-iconlinks" role="list" data-sc-key="\/lists\/social">/);
  assert.match(html, /<ul class="lk-iconlinks sc-menu-soc" role="list" aria-label="Find us" data-sc-key="\/lists\/social" data-sc-attr="aria-label=footer\.social">/);
});

test('the glyphs: one file, each drawing the one Simple Icons publishes, unchanged, with its licence', () => {
  const all = read('public/look/social/icons.svg');
  const inFile = [...all.matchAll(/<symbol id="([a-z]+)" viewBox="0 0 24 24">([\s\S]*?)<\/symbol>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(inFile.map((x) => x[0]), [...S.NETWORK_IDS, 'spotify', 'applepodcasts', 'headphones'], 'every network the document may name, the podcast\'s places (step 41) and the site\'s own headphones');
  for (const [id, drawn] of inFile.filter((x) => x[0] !== 'headphones')) {
    const m = /^<svg role="img" viewBox="0 0 24 24" xmlns="http:\/\/www\.w3\.org\/2000\/svg"><title>[^<]+<\/title>(<path d="[^"]+"\/>)<\/svg>\s*$/.exec(read(`public/look/social/${id}.svg`));
    assert.ok(m, `${id}.svg as its package publishes it`);
    assert.equal(drawn, m[1], id);
  }
  assert.doesNotMatch(all, /<script|\son\w+=|href=|style=|fill=/i, 'drawings only, in the colour of the link');
  assert.match(read('public/look/social/LICENSE.md'), /CC0/);
  assert.ok(Buffer.byteLength(all) < 9 * 1024);
});

test('Editor Mode: the Social links group, its checks in the server\'s words, and what the link check is asked', () => {
  const ctx = pageWindow();
  for (const f of ['editor-core.js', 'editor-tools.js']) vm.runInNewContext(read('public/admin/' + f), ctx);
  const C = ctx.SCEDITCORE, spec = plain(specJson()), doc = plain(defaultDocument());
  const m = C.build(spec, doc);
  assert.equal(m.byGroup['list-social'].label, 'Social links');
  assert.ok(m.byGroup['header-footer'].links.includes('list-social'), 'Header and footer says it is here too');
  assert.equal(C.resolve(m, '/lists/social').group.id, 'list-social');
  const f = m.fields['/lists/social'];
  assert.deepEqual(plain(f.item.network.labels), { facebook: 'Facebook', meetup: 'Meetup', linktree: 'Linktree', instagram: 'Instagram', youtube: 'YouTube' });
  const it = C.newItem(f.item, ['facebook']);
  assert.deepEqual(plain(it), { id: 'item', network: 'facebook', label: '', url: '' });
  assert.deepEqual(plain(C.checkDoc(spec, m, doc, doc)), []);
  const d = plain(doc); d.lists.social.push(plain(it)); d.lists.social[3].network = 'meetup';
  assert.deepEqual(plain(C.checkDoc(spec, C.build(spec, d), d, doc)).map((e) => e.pointer), ['/lists/social/3/url', '/lists/social/4/label', '/lists/social/4/url']);
  assert.deepEqual(plain(C.changes(m, doc, d)).map((c) => [c.label, c.summary]), [['Social links', '1 link added, 1 changed']]);
  const urls = plain(C.checkUrls(spec, m, doc, null));
  for (const [, , url] of FOUR) assert.ok(urls.includes(url), url);
});
