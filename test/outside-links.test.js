// Step 42: every link to another site in what we ship. The site's own document (lib/site/default.js), the three public
// pages' templates, everything under public/ and the seeds: each address on another site is https, on a host one of the
// lists in public/shared/ names (social.js's networks, podcast.js's places), and keeps no tracking part. What the team
// writes in Editor Mode and in the portal is checked as it is saved, by the same functions (site-social, site-podcast and
// site-sponsors tests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultDocument } from '../lib/site/default.js';
import { OLD_SPONSORS_PAGE } from '../lib/site/upgrade.js';
import { NETWORKS, networkOf, socialProblem, cleanLink } from '../public/shared/social.js';
import { SERVICES, serviceOf, podcastProblem } from '../public/shared/podcast.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

// The links still going to the old site, each with its line in docs/roadmap.md's 1.0 list. Take one off here as it goes.
const OLD_SITE = [OLD_SPONSORS_PAGE];
// Addresses that are not links: a name for a kind of XML, an XMP block's mark, and the example in a field's hint.
const NOT_LINKS = [/^http:\/\/www\.w3\.org\/(2000\/svg|1999\/xlink)$/, /^http:\/\/ns\.adobe\.com\/xap\//, /^https:\/\/example\.com\b/];

// The guide the portal's "Is PayPal ready?" opens (step 50): this repository's own page, for owners.
const OUR_DOCS = 'https://github.com/aqua-019/SunCir01/blob/main/docs/';

// What is wrong with an address on another site, or null.
function wrong(url) {
  if (!/^https:\/\//.test(url)) return 'not https';
  const network = networkOf(url), place = serviceOf(url);
  if (!network && !place) return 'on a host public/shared/ does not name';
  if (cleanLink(url).removed) return 'keeps a tracking part';
  // YouTube is on both lists: either one's check will do.
  const problems = [network && socialProblem(network, url), place && podcastProblem(url)].filter((p) => p !== null);
  const passed = (network ? 1 : 0) + (place ? 1 : 0) - problems.length;
  return passed ? null : problems[0].code;
}
// With its scheme, or starting // where an address can start (not the end of a pattern: /^https:\/\//i.test).
const ADDRESS = /(?:https?:|(?<=["'`(=\s]))\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#][^\s"'`<>\\)]*)?/gi;
const addressesIn = (text) => (text.match(ADDRESS) || []).map((u) => u.replace(/[.,;:]+$/, ''));

function strings(value, path = '', out = []) {
  if (typeof value === 'string') out.push([path, value]);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) strings(v, `${path}/${k}`, out);
  return out;
}
function filesUnder(folder) {
  return readdirSync(join(ROOT, folder), { withFileTypes: true, recursive: true })
    .filter((f) => f.isFile() && /\.(js|mjs|html|css|svg|json|webmanifest)$/.test(f.name))
    .map((f) => relative(ROOT, join(f.parentPath, f.name)))
    .filter((f) => !f.includes('/vendor/')); // another project's file, as it published it
}

test('the check itself: http, a host not named, and a tracking part are each refused', () => {
  assert.equal(wrong('http://www.meetup.com/a-group/'), 'not https');
  assert.equal(wrong('//www.meetup.com/a-group/'), 'not https');
  assert.match(wrong('https://meetup.com.example.org/a-group/'), /does not name/);
  assert.equal(wrong('https://www.instagram.com/sunsetcircuit?igsh=abc'), 'keeps a tracking part');
  assert.equal(wrong('https://open.spotify.com/show/abc?si=def'), 'has_tracking');
  for (const good of ['https://www.instagram.com/sunsetcircuit', 'https://open.spotify.com/show/abc', 'https://www.youtube.com/@sashahodder', 'https://www.youtube.com/watch?v=abc']) assert.equal(wrong(good), null, good);
  assert.deepEqual(addressesIn('see <a href="http://a.example.com/x?y=1">it</a>, or //b.example.com.'), ['http://a.example.com/x?y=1', '//b.example.com']);
});

test('the default document: every link to another site is https, on a named host, with no tracking part', () => {
  const doc = defaultDocument();
  const found = strings(doc).flatMap(([path, s]) => addressesIn(s).map((url) => [path, url]));
  const bad = found.filter(([, url]) => !OLD_SITE.includes(url)).map(([path, url]) => [path, url, wrong(url)]).filter(([, , w]) => w);
  assert.deepEqual(bad, []);
  for (const s of doc.lists.social) assert.equal(socialProblem(s.network, s.url), null, s.id);
  for (const p of doc.lists.podcast) assert.equal(podcastProblem(p.url, p.service), null, p.id);
  assert.ok(found.length >= doc.lists.social.length + doc.lists.podcast.length, 'the addresses are found at all');
  // The old site: only what the list above says, and each of them is in the roadmap's 1.0 list.
  const old = [...new Set(found.map(([, url]) => url).filter((url) => /(^|\.)sunset-circuit\.com$/.test(new URL(url, 'https://x.test').hostname)))];
  assert.deepEqual(old, OLD_SITE);
  const roadmap = read('docs/roadmap.md');
  for (const url of OLD_SITE) assert.ok(roadmap.includes(`\`${url}\``), `${url} is in docs/roadmap.md's 1.0 list`);
});

test('the templates, public/ and the seeds have no other link to another site, but two to our own guides, which are there', () => {
  const files = [...filesUnder('site/templates'), ...filesUnder('public'), ...readdirSync(join(ROOT, 'scripts')).filter((f) => /seed.*\.mjs$/.test(f)).map((f) => `scripts/${f}`)];
  assert.ok(files.length > 60, `${files.length} files read`);
  const guides = files.flatMap((f) => addressesIn(read(f)).filter((url) => url.startsWith(OUR_DOCS)).map((url) => [f, url]));
  assert.deepEqual(guides, [['public/admin/bitcoin.js', `${OUR_DOCS}bitcoin.md`], ['public/admin/paypal.js', `${OUR_DOCS}paypal-turn-on.md`]]);
  assert.match(read('docs/bitcoin.md'), /^# Paying in bitcoin$/m);
  assert.match(read('docs/paypal-turn-on.md'), /^# Turning PayPal on$/m);
  const bad = files.flatMap((f) => addressesIn(read(f)).filter((url) => !NOT_LINKS.some((n) => n.test(url)) && !url.startsWith(OUR_DOCS))
    .map((url) => [f, url, wrong(url)]).filter(([, , w]) => w));
  assert.deepEqual(bad, []);
});

test('the hosts the two lists name are whole hosts, in small letters', () => {
  for (const { hosts } of [...Object.values(NETWORKS), ...Object.values(SERVICES)]) for (const h of hosts) assert.match(h, /^[a-z0-9-]+(\.[a-z0-9-]+)+$/, h);
});
