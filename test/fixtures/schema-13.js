// The default document as step 50 had it: schema 13, before step 51 brought the words of paying in bitcoin.
import { defaultDocument } from '../../lib/site/default.js';
import { WORDS_51 } from '../../lib/site/upgrade.js';

export function asSchema13(doc = defaultDocument()) {
  const out = { ...JSON.parse(JSON.stringify(doc)), schema: 13 };
  for (const k of WORDS_51) delete out.words[k];
  return out;
}
