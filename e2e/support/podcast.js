// The winners' episodes for the tests (step 41): made-up titles and links on the seed's past events whose results are on
// the site. Nothing in the tests opens one: the links go to other sites.
import { sql } from './fixtures.js';

export const EPISODES = [
  { slug: 'oct14', event: 'October Circuit', day: 'Oct 14, 2026', title: 'The October winners, and the plank nobody saw coming', url: 'https://open.spotify.com/episode/e2eOctober' },
  { slug: 'sep12', event: 'September Circuit', day: 'Sep 12, 2026', title: 'September: racing your own number', url: 'https://www.youtube.com/watch?v=e2eSeptember' },
  { slug: 'apr5', event: 'April Circuit', day: 'Apr 5, 2026', title: 'April’s first-timers', url: 'https://www.buzzsprout.com/2500000/1-april' },
];

/** Puts `episodes` on their events, and takes any other off. */
export function addEpisodes(episodes = EPISODES) {
  dropEpisodes();
  for (const e of episodes) sql.run(`update public.events set episode_title = ${sql.literal(e.title)}, episode_url = ${sql.literal(e.url)} where slug = ${sql.literal(e.slug)}`);
}
export function dropEpisodes() {
  sql.run('update public.events set episode_title = null, episode_url = null where episode_url is not null');
}
