// The default document as step 43 to 45 had it: schema 11, before step 46 took the last words from the build. Every word
// step 46 changed says what it said, the words it added are not there and the ones it took out are (their text from
// production's first version, test/fixtures/site-v1.json). For the tests of the upgrades.
import { readFileSync } from 'node:fs';
import { defaultDocument } from '../../lib/site/default.js';
import { FAQ_46_WAS, HOME_META_46_WAS, WORDS_46, WORDS_46_GONE, WORDS_46_WAS } from '../../lib/site/upgrade.js';

const V1 = JSON.parse(readFileSync(new URL('./site-v1.json', import.meta.url), 'utf8'));

export function asSchema11(doc = defaultDocument()) {
  const out = { ...JSON.parse(JSON.stringify(doc)), schema: 11 };
  for (const k of WORDS_46) delete out.words[k];
  for (const k of WORDS_46_GONE) out.words[k] = V1.words[k] || 'Soon';
  Object.assign(out.words, WORDS_46_WAS);
  for (const x of out.lists.faq.flatMap((g) => g.items)) if (FAQ_46_WAS[x.id]) x.a = FAQ_46_WAS[x.id];
  Object.assign(out.meta.pages.home, HOME_META_46_WAS);
  return out;
}
