// The default document as step 46 to 49 had it: schema 12, before step 50 named the pay page's states and its receipt.
import { defaultDocument } from '../../lib/site/default.js';
import { WORDS_50 } from '../../lib/site/upgrade.js';

export function asSchema12(doc = defaultDocument()) {
  const out = { ...JSON.parse(JSON.stringify(doc)), schema: 12 };
  for (const k of WORDS_50) delete out.words[k];
  return out;
}
