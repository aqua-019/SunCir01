// The rules for links to other sites (step 39). The social links: the networks the site can link to, each one's own hosts, and the check on a link's
// address. The one copy: the server imports it by path (lib/site/spec.js, lib/site/schema.js) and Editor Mode loads it
// as it is, with <script type="module">, before the classic scripts that read window.SCSOCIAL. The public pages do not
// load it: their links are drawn on the server.
//
// Pure: no DOM, no fetch, no keys, no process, no timers, and no import. The last line sets window.SCSOCIAL in a
// browser and nothing in Node. Written for every browser that runs modules: no ?. or ??, no object spread.
//
// A link is https on its network's own host, with no name, password or port in front of or behind it, and with no query
// string and no fragment: that is where an address carries who shared it and from where. cleanSocial takes both off an
// address somebody pasted, and says whether it did.

export const NETWORKS = Object.freeze({
  facebook: Object.freeze({ name: 'Facebook', hosts: Object.freeze(['facebook.com', 'www.facebook.com', 'm.facebook.com']) }),
  meetup: Object.freeze({ name: 'Meetup', hosts: Object.freeze(['meetup.com', 'www.meetup.com']) }),
  linktree: Object.freeze({ name: 'Linktree', hosts: Object.freeze(['linktr.ee']) }),
  instagram: Object.freeze({ name: 'Instagram', hosts: Object.freeze(['instagram.com', 'www.instagram.com']) }),
  youtube: Object.freeze({ name: 'YouTube', hosts: Object.freeze(['youtube.com', 'www.youtube.com', 'youtu.be']) }),
});

export const NETWORK_IDS = Object.freeze(['facebook', 'meetup', 'linktree', 'instagram', 'youtube']);

export const SOCIAL_MAX = 8;

const URL_MAX = 300;

const known = (network) => NETWORK_IDS.indexOf(network) >= 0;

// The network whose own host an address is on, or null.
export function networkOf(url) {
  let host = '';
  try { host = new URL(String(url)).hostname.toLowerCase(); } catch (x) { return null; }
  for (let i = 0; i < NETWORK_IDS.length; i++) if (NETWORKS[NETWORK_IDS[i]].hosts.indexOf(host) >= 0) return NETWORK_IDS[i];
  return null;
}

// What is wrong with a link's address, { code, message }, or null when it may be used.
export function socialProblem(network, url) {
  if (!known(network)) return { code: 'bad_network', message: 'Choose which network it is.' };
  const N = NETWORKS[network];
  const s = typeof url === 'string' ? url : '';
  if (!s) return { code: 'empty', message: 'Paste the address of the page on ' + N.name + '.' };
  if (!/^https:\/\//.test(s)) return { code: 'not_https', message: 'The address must start https://, like https://' + N.hosts[0] + '/your-page.' };
  if (s.length > URL_MAX || /[\s"'<>`\\]/.test(s)) return { code: 'bad_link', message: 'That address is too long, or has a space or a character a link cannot hold.' };
  if (s.indexOf('?') >= 0 || s.indexOf('#') >= 0) return { code: 'has_tracking', message: 'Take off everything from the ? or the # on: that part is for tracking.' };
  let u = null;
  try { u = new URL(s); } catch (x) { return { code: 'bad_link', message: 'That is not a web address.' }; }
  if (u.username || u.password || u.port || /^https:\/\/[^/]*[@:]/.test(s)) return { code: 'bad_link', message: 'The address cannot have a name, a password or a port in it.' };
  if (N.hosts.indexOf(u.hostname.toLowerCase()) < 0) {
    const other = networkOf(s);
    return { code: 'wrong_host', message: other ? 'That address is on ' + NETWORKS[other].name + '. Choose ' + NETWORKS[other].name + ' as the network, or paste the ' + N.name + ' one.'
      : 'A ' + N.name + ' link is on ' + (N.hosts.length > 1 ? N.hosts.slice(0, -1).join(', ') + ' or ' + N.hosts[N.hosts.length - 1] : N.hosts[0]) + '.' };
  }
  return null;
}

// An address as it was pasted, without the spaces around it and without its query string and fragment: { url, removed }.
export function cleanSocial(text) {
  const s = String(text == null ? '' : text).trim();
  const at = s.search(/[?#]/);
  return at < 0 ? { url: s, removed: false } : { url: s.slice(0, at), removed: true };
}

// A sponsor's own address (any https site), without the spaces around it and without the parts that only say who sent the
// visitor and from where; the rest of a query string stays, since a page may need it. { url, removed }.
const TRACKING = /^(utm_[a-z0-9_]*|fbclid|gclid|gbraid|wbraid|dclid|msclkid|ttclid|twclid|li_fat_id|igsh|igshid|mc_cid|mc_eid|_hsenc|_hsmi|mkt_tok|yclid)$/i;
export function cleanLink(text) {
  const s = String(text == null ? '' : text).trim();
  const hash = s.indexOf('#'), end = hash < 0 ? s.length : hash, q = s.indexOf('?');
  if (q < 0 || q > end) return { url: s, removed: false };
  const all = s.slice(q + 1, end).split('&'), kept = all.filter((p) => !TRACKING.test(p.split('=')[0]));
  if (kept.length === all.length) return { url: s, removed: false };
  return { url: s.slice(0, q) + (kept.length ? '?' + kept.join('&') : '') + s.slice(end), removed: true };
}

if (typeof window !== 'undefined') window.SCSOCIAL = { NETWORKS, NETWORK_IDS, SOCIAL_MAX, networkOf, socialProblem, cleanSocial, cleanLink };
