// Brings a site document saved under an older schema up to the current one (spec.js SCHEMA). It runs before every
// check and every drawing: api/page.js, the portal's GET site and GET site/version (so the Editor only ever sees the
// current schema), and every save and publish. A version saved under schema 1 stays as it was in the database until it
// is saved again: a restored schema 1 or 2 version becomes schema 3 at its first save. The steps run one after
// another, so a schema 1 document goes through 1 -> 2 and then 2 -> 3. Pure; never throws for a document it cannot
// read, which the validator then refuses.
//
// 1 -> 2 (step 13): each section's visible true becomes show 'all' and false 'none'; each gets its type's first layout
// (0.2's own, which adds no class and no markup) and its type as its id; nav gains the announcement banner, switched
// off and empty. Nothing else changes, so the page draws the same, word for word.
//
// 2 -> 3 (step 14): the theme, a string ('start-line'), becomes { id: <that string>, motion: true, water: true,
// sound: true }: the same theme with every switch on, so the page draws the same, pixel for pixel.

import { SCHEMA, SECTION_TYPES, LAYOUTS, BANNER_DEFAULT } from './spec.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function from1(doc) {
  const out = { ...doc, schema: 2 };
  if (Array.isArray(doc.sections)) {
    out.sections = doc.sections.map((s) => {
      if (!isObj(s)) return s;
      const known = SECTION_TYPES.includes(s.type);
      const show = s.visible === true ? 'all' : s.visible === false ? 'none' : s.visible;
      return { id: known ? s.type : s.id, type: s.type, show, layout: known ? LAYOUTS[s.type][0].id : null };
    });
  }
  if (isObj(doc.nav) && !('banner' in doc.nav)) out.nav = { ...doc.nav, banner: { ...BANNER_DEFAULT } };
  return out;
}

function from2(doc) {
  const out = { ...doc, schema: 3 };
  if (typeof doc.theme === 'string') out.theme = { id: doc.theme, motion: true, water: true, sound: true };
  return out;
}

const STEPS = { 1: from1, 2: from2 };

export function upgrade(doc) {
  if (!isObj(doc)) return doc;
  if (doc.schema === SCHEMA || !Object.prototype.hasOwnProperty.call(STEPS, doc.schema)) return doc;
  let out = JSON.parse(JSON.stringify(doc));
  while (out.schema !== SCHEMA && Object.prototype.hasOwnProperty.call(STEPS, out.schema)) out = STEPS[out.schema](out);
  return out;
}
