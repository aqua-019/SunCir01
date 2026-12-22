// The rules for the podcast's links (step 41): the places an episode or the show may be on, each one's own hosts, the
// check on a link's address, and what is kept of one that was pasted. The one copy: the server imports it by path
// (lib/results.js, lib/site/spec.js, lib/site/schema.js, lib/site/render.js), and the portal and Editor Mode load it as
// it is, with <script type="module">, before the classic scripts that read window.SCPODCAST. The public pages do not
// load it: what they show was checked before it was saved.
//
// Pure: no DOM, no fetch, no keys, no process, no timers, and no import. The last line sets window.SCPODCAST in a
// browser and nothing in Node. Written for every browser that runs modules: no ?. or ??, no object spread.
//
// A link is https on one of these hosts, with no name, password or port, no fragment, and no query string but the v that
// says which video a YouTube link is. That is all cleanEpisode keeps of an address somebody pasted.

export const SERVICES = Object.freeze({
  spotify: Object.freeze({ name: 'Spotify', hosts: Object.freeze(['open.spotify.com']) }),
  apple: Object.freeze({ name: 'Apple Podcasts', hosts: Object.freeze(['podcasts.apple.com']) }),
  youtube: Object.freeze({ name: 'YouTube', hosts: Object.freeze(['youtube.com', 'www.youtube.com', 'youtu.be']) }),
  buzzsprout: Object.freeze({ name: 'Buzzsprout', hosts: Object.freeze(['www.buzzsprout.com']) }),
});

export const SERVICE_IDS = Object.freeze(['spotify', 'apple', 'youtube', 'buzzsprout']);

// How many places the show can be listened on, how long an episode's title is and how long a link.
export const SHOW_MAX = 6;
export const TITLE_MAX = 120;
export const LINK_MAX = 300;

const VIDEO = /^[A-Za-z0-9_-]{1,64}$/;

function parsed(url) {
  try { return new URL(String(url)); } catch (x) { return null; }
}

// The place an address is on, or null.
export function serviceOf(url) {
  const u = parsed(url), host = u ? u.hostname.toLowerCase() : '';
  for (let i = 0; i < SERVICE_IDS.length; i++) if (SERVICES[SERVICE_IDS[i]].hosts.indexOf(host) >= 0) return SERVICE_IDS[i];
  return null;
}

// What is wrong with a link's address, { code, message }, or null when it may be used. service: the place it has to be
// on (a link to the show names one), or nothing for any of the four (an episode).
export function podcastProblem(url, service) {
  if (service && SERVICE_IDS.indexOf(service) < 0) return { code: 'bad_service', message: 'Choose where it is.' };
  const s = typeof url === 'string' ? url : '', name = service ? SERVICES[service].name : '';
  if (!s) return { code: 'empty', message: service ? 'Paste the show’s address on ' + name + '.' : 'Paste the episode’s link.' };
  if (!/^https:\/\//.test(s)) return { code: 'not_https', message: 'The link must start https://.' };
  if (s.length > LINK_MAX || /[\s"'<>`\\]/.test(s)) return { code: 'bad_link', message: 'That link is too long, or has a space or a character a link cannot hold.' };
  const u = parsed(s);
  if (!u) return { code: 'bad_link', message: 'That is not a web address.' };
  if (u.username || u.password || u.port || /^https:\/\/[^/?#]*[@:]/.test(s)) return { code: 'bad_link', message: 'The link cannot have a name, a password or a port in it.' };
  const on = serviceOf(s);
  if (!on) return { code: 'wrong_host', message: service ? 'A ' + name + ' link is on ' + SERVICES[service].hosts.join(' or ') + '.' : 'The link must be on YouTube, Spotify, Apple Podcasts or Buzzsprout.' };
  if (service && on !== service) return { code: 'wrong_host', message: 'That link is on ' + SERVICES[on].name + '. Choose ' + SERVICES[on].name + ', or paste the ' + name + ' one.' };
  if (cleanEpisode(s).url !== s) return { code: 'has_tracking', message: 'Take off everything from the ? or the # on: that part is for tracking.' };
  if (u.pathname === '/' || (on === 'youtube' && u.pathname === '/watch' && !u.search)) return { code: 'no_page', message: 'That is only the front of ' + SERVICES[on].name + '. Paste the link of the page itself.' };
  return null;
}

// An address as it was pasted, without the spaces around it, its fragment and its query string, except a YouTube link's
// v: { url, removed }.
export function cleanEpisode(text) {
  const s = String(text == null ? '' : text).trim(), at = s.search(/[?#]/);
  if (at < 0) return { url: s, removed: false };
  let url = s.slice(0, at);
  if (s.charAt(at) === '?' && serviceOf(url) === 'youtube') {
    const v = s.slice(at + 1).split('#')[0].split('&').filter((p) => p.slice(0, 2) === 'v=' && VIDEO.test(p.slice(2)))[0];
    if (v) url += '?' + v;
  }
  return { url: url, removed: url !== s };
}

if (typeof window !== 'undefined') window.SCPODCAST = { SERVICES, SERVICE_IDS, SHOW_MAX, TITLE_MAX, LINK_MAX, serviceOf, podcastProblem, cleanEpisode };
