// Step 40: an event's flyers, on the site: the six words and the upgrade that adds them (schema 9), the thumbnail's
// addresses, and the file the share sheet takes. What the data and the portal's routes do is in media.test.js,
// admin-media.test.js and test/db/flyers.test.js; the card, the viewer, Download and Share in e2e/journeys/flyers.spec.js.
// Pure: no database, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { defaultDocument, DEFAULT_WORDS } from '../lib/site/default.js';
import { upgrade, WORDS_40 } from '../lib/site/upgrade.js';
import { validate } from '../lib/site/schema.js';
import { WORDS, browserWords } from '../lib/site/spec.js';
import { siteData } from '../lib/site/render.js';
import * as photos from '../public/shared/photos.js';

test('the words: six, at their defaults, for the home page only', () => {
  assert.deepEqual(WORDS_40.map((k) => [k, DEFAULT_WORDS[k]]), [
    ['events.card.flyer', 'See the flyer'], ['events.card.flyer_alt', "{event}'s flyer"], ['viewer.flyer', 'Flyer {n} of {total}'],
    ['viewer.download', 'Download'], ['viewer.share', 'Share'], ['viewer.copied', 'Link copied']]);
  for (const k of WORDS_40) {
    assert.ok(WORDS[k], `${k} is in the spec`);
    assert.ok(browserWords('home').includes(k), `${k} goes to the home page`);
    assert.ok(!browserWords('gallery').includes(k), `${k} stays off the gallery, which shows no flyers`);
  }
  assert.equal(WORDS['events.card.flyer_alt'].kind, 'label', 'plain text: it goes in an alt');
});

test('schema 9: a schema 8 document takes the six words, keeps the team\'s own and everything else', () => {
  const eight = (change = () => {}) => {
    const d = { ...defaultDocument(), schema: 8 };
    for (const k of WORDS_40) delete d.words[k];
    change(d);
    return d;
  };
  assert.equal(validate(eight()).ok, false, 'not the current schema');
  const old = eight();
  assert.deepEqual(upgrade(old), defaultDocument());
  assert.equal(old.schema, 8, 'the upgrade leaves its argument alone');
  assert.ok(!('viewer.share' in old.words));
  const own = upgrade(eight((d) => { d.words['viewer.share'] = 'Send it'; d.words['hero.title'] = 'Our own title'; d.lists.social = []; }));
  assert.equal(own.words['viewer.share'], 'Send it');
  assert.equal(own.words['hero.title'], 'Our own title');
  assert.deepEqual(own.lists.social, []);
  assert.equal(validate(own).ok, true);
  assert.equal(JSON.parse(siteData(own, 'home')).words['viewer.share'], 'Send it', 'the page is sent the team\'s word');
});

test('a flyer\'s own words may use its event, the count its two numbers, and nothing else', () => {
  const codes = (k, text) => { const d = defaultDocument(); d.words[k] = text; return validate(d).errors.map((e) => e.path); };
  assert.deepEqual(codes('events.card.flyer_alt', 'The flyer for {event}'), []);
  assert.deepEqual(codes('viewer.flyer', '{n} / {total}'), []);
  assert.deepEqual(codes('viewer.download', 'Save {n}'), ['/words/viewer.download']);
});

test('the thumbnail: the small file\'s optimized copies, for the card\'s portrait box', () => {
  const src = 'https://abc123.public.blob.vercel-storage.com/media/jun15/x-thumb.jpg';
  const p = photos.cover(src, 'flyer', 800, 1000);
  assert.equal(p.srcset, [384, 640].map((w) => `/_vercel/image?url=${encodeURIComponent(src)}&w=${w}&q=75 ${Math.min(w, 512)}w`).join(', '));
  assert.equal(p.sizes, '112px');
  assert.equal(photos.cover(src, 'flyer', 1000, 1000).sizes, '140px', 'a square one is cut at the sides');
});

test('SCAPI.picture: the file for the share sheet, asked for as a JPEG from this site, never a throw', async () => {
  const calls = [];
  const answers = [{ ok: true, status: 200, type: 'image/jpeg' }, { ok: false, status: 402, type: 'application/json' }];
  const window = {};
  window.fetch = (url, opt) => {
    calls.push([url, opt.method, opt.headers.accept]);
    const a = answers.shift();
    return Promise.resolve({ ok: a.ok, status: a.status, headers: { get: (k) => (k === 'content-type' ? a.type : null) },
      blob: () => Promise.resolve({ type: a.type }), json: () => Promise.resolve({}) });
  };
  vm.runInNewContext(readFileSync(new URL('../public/api.js', import.meta.url), 'utf8'), { window, fetch: window.fetch, setTimeout, clearTimeout, Promise });
  const at = photos.address('https://abc123.public.blob.vercel-storage.com/media/jun15/x.jpg', 2048);
  const got = await window.SCAPI.picture(at);
  assert.equal(got.ok, true);
  assert.equal(got.file.blob.type, 'image/jpeg');
  assert.deepEqual(calls, [[at, 'GET', 'image/jpeg']]);
  assert.ok(at.startsWith('/_vercel/image?'), 'this site\'s own address, so no other site has to allow it');
  assert.equal((await window.SCAPI.picture(at)).file, undefined, 'refused: no file, and the link is shared alone');
});
