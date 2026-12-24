// Is Bitcoin ready? (step 51): one line for each part, from the settings alone (bitcoinLines) and then from what the
// service answers (checkBitcoin, behind the portal's POST bitcoin/check). As lib/pay/ready.js does it for PayPal: every line
// is a code, yes, no or not known, and the names of what is missing, never a key or a part of one. The words for the codes
// are the portal's (public/admin/bitcoin.js), the guide is docs/bitcoin.md.
//
// A line: { part, ok, code, missing? }. ok: true, false, or null for not known.
//   key      missing (names) | set | accepted | refused | unreachable
//   mode     missing (names) | unknown | fits | dev_on_live | live_on_preview     and want: dev or live
//   settle   bitcoin | dollars       what is asked of the service: a choice, so always ok
//   service  absent (the site has no adapter for it) | waiting (the key and the mode come first) | not_asked | answers | silent

import { bitcoinConfig } from './index.js';

export function bitcoinLines(env = process.env) {
  const c = bitcoinConfig(env);
  const raw = String(env.OPENNODE_ENV ?? '').trim().toLowerCase();
  const live = env.VERCEL_ENV === 'production';
  const known = raw === 'dev' || raw === 'live';
  const mode = !raw ? 'missing' : !known ? 'unknown' : c.wrong ? (live ? 'dev_on_live' : 'live_on_preview') : 'fits';
  return [
    c.key ? { part: 'key', ok: null, code: 'set' } : { part: 'key', ok: false, code: 'missing', missing: ['OPENNODE_API_KEY'] },
    { part: 'mode', ok: mode === 'fits', code: mode, want: live ? 'live' : 'dev', ...(mode === 'missing' ? { missing: ['OPENNODE_ENV'] } : {}) },
    { part: 'settle', ok: true, code: c.settle },
    !c.ready ? { part: 'service', ok: false, code: 'absent' } : { part: 'service', ok: null, code: c.configured ? 'not_asked' : 'waiting' },
  ];
}

/** ready, on (nobody has asked the service), off (something is missing or wrong). */
export const bitcoinState = (lines) => (lines.some((l) => l.ok === false) ? 'off' : lines.every((l) => l.ok) ? 'ready' : 'on');

/** The same lines, with what the service said. client: the four things, or null when bitcoin is off. */
export async function checkBitcoin(env, client) {
  const lines = bitcoinLines(env);
  if (!client) return lines;
  const a = await client.check();
  return lines.map((l) => (l.part === 'key' ? { ...l, ok: a.ok ? true : a.refused ? false : null, code: a.ok ? 'accepted' : a.refused ? 'refused' : 'set' }
    : l.part === 'service' ? { ...l, ok: a.ok || a.refused ? true : false, code: a.ok || a.refused ? 'answers' : 'silent' } : l));
}
