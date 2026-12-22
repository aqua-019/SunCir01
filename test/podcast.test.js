// Step 41: the podcast. The shared rule for its links (public/shared/podcast.js: the four places and their hosts, https
// only, no query string but YouTube's v, no fragment), and the winners' episode in the public answers. The portal's
// route is in admin-results.test.js, the database in test/db/episodes.test.js, and what the pages do with it in
// e2e/journeys/podcast.spec.js. Pure: no database, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../public/shared/podcast.js';
import { episodeOf, publicResultsOf, resultsScreenOf } from '../lib/results.js';
import { toPublicEvent } from '../lib/events.js';

const code = (url, service) => { const p = P.podcastProblem(url, service); return p ? p.code : null; };

test('the hosts: YouTube, Spotify, Apple Podcasts and Buzzsprout, each its own and no others', () => {
  assert.deepEqual(Object.fromEntries(P.SERVICE_IDS.map((id) => [id, [...P.SERVICES[id].hosts]])), {
    spotify: ['open.spotify.com'], apple: ['podcasts.apple.com'],
    youtube: ['youtube.com', 'www.youtube.com', 'youtu.be'], buzzsprout: ['www.buzzsprout.com'],
  });
  for (const id of P.SERVICE_IDS) for (const host of P.SERVICES[id].hosts) {
    assert.equal(code(`https://${host}/one`), null, host);
    assert.equal(code(`https://${host}/one`, id), null, `${host} as ${id}`);
    assert.equal(P.serviceOf(`https://${host}/one`), id);
  }
  for (const url of ['https://example.com/one', 'https://spotify.com/one', 'https://buzzsprout.com/1', 'https://feeds.buzzsprout.com/1.rss',
    'https://open.spotify.com.example.com/e', 'https://notyoutu.be/x', 'https://m.youtube.com/watch']) assert.equal(code(url), 'wrong_host', url);
  assert.equal(code('https://youtu.be/one', 'spotify'), 'wrong_host', 'a link to the show is on the place it names');
  assert.match(P.podcastProblem('https://youtu.be/one', 'spotify').message, /on YouTube/);
  assert.equal(code('https://youtu.be/one', 'soundcloud'), 'bad_service');
});

test('what is refused: not https, no address, a name, password or port, an address too long, and a front page', () => {
  assert.equal(code(''), 'empty');
  assert.equal(code(undefined), 'empty');
  assert.equal(code('http://youtu.be/one'), 'not_https');
  assert.equal(code('javascript:alert(1)'), 'not_https');
  assert.equal(code('https://me@youtu.be/one'), 'bad_link');
  assert.equal(code('https://youtu.be:8443/one'), 'bad_link');
  assert.equal(code('https://youtu.be/one"onclick'), 'bad_link');
  assert.equal(code(`https://youtu.be/${'a'.repeat(P.LINK_MAX)}`), 'bad_link');
  assert.equal(code('https://open.spotify.com/'), 'no_page');
  assert.equal(code('https://open.spotify.com'), 'no_page');
  assert.equal(code('https://www.youtube.com/watch'), 'no_page', 'a video with no v is no video');
  assert.equal(code('https://www.youtube.com/@sashahodder'), null, 'a channel, whose name starts with @');
});

test('what is kept of a link: YouTube\'s v, and nothing else after the ? or the #', () => {
  const clean = (s) => P.cleanEpisode(s).url;
  assert.equal(clean('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&si=AbC#t=1'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(clean('https://youtube.com/watch?feature=shared&v=dQw4w9WgXcQ'), 'https://youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(clean('https://youtu.be/dQw4w9WgXcQ?si=AbC'), 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(clean('https://www.youtube.com/watch?v=<x>'), 'https://www.youtube.com/watch');
  assert.equal(clean(' https://open.spotify.com/episode/4rOo?si=x&v=1 '), 'https://open.spotify.com/episode/4rOo', 'v is YouTube\'s alone');
  assert.equal(clean('https://podcasts.apple.com/us/podcast/x/id1876578930?i=1000'), 'https://podcasts.apple.com/us/podcast/x/id1876578930');
  assert.deepEqual(P.cleanEpisode('https://youtu.be/a'), { url: 'https://youtu.be/a', removed: false });
  assert.deepEqual(P.cleanEpisode('https://www.youtube.com/watch?v=a'), { url: 'https://www.youtube.com/watch?v=a', removed: false });
  assert.equal(P.cleanEpisode('https://youtu.be/a?b').removed, true);
  assert.deepEqual(P.cleanEpisode(null), { url: '', removed: false });
  for (const url of ['https://youtu.be/a?si=1', 'https://youtu.be/a#t=1', 'https://www.youtube.com/watch?v=a&t=1', 'https://open.spotify.com/episode/a?v=1']) {
    assert.equal(code(url), 'has_tracking', url);
    assert.equal(code(P.cleanEpisode(url).url), null, `${url}, cleaned`);
  }
});

test('the public answers: an event with an episode carries { title, url }; without one it has no such key', () => {
  const episode = { title: 'The December winners', url: 'https://youtu.be/abc' };
  const event = (over) => ({ slug: 'dec19', name: 'December', event_date: '2026-12-19', challenges: ['run'], results: [{ id: 'a', challenge: 'run', name: 'Ben S.', value: 80 }], ...over });
  const board = (over) => publicResultsOf({ events: [event(over)] }).events[0];
  assert.deepEqual(board({ episode }).episode, episode);
  assert.deepEqual(Object.keys(board({ episode: { ...episode, by: 'Jo' } }).episode), ['title', 'url'], 'only these keys leave');
  for (const over of [{}, { episode: null }, { episode: { title: 'Alone' } }, { episode: { title: 'Elsewhere', url: 'https://example.com/a' } }]) {
    assert.ok(!('episode' in board(over)), JSON.stringify(over));
  }
  const row = { slug: 'dec19', name: 'December', event_date: '2026-12-19', kind: 'free', status: 'open' };
  assert.deepEqual(toPublicEvent({ ...row, episode }).episode, episode);
  assert.ok(!('episode' in toPublicEvent(row)), 'before 0019, or with none');
  assert.equal(resultsScreenOf({ event: {} }).event.episode, null, 'the portal says none with null');
  assert.equal(episodeOf(undefined), null);
});
