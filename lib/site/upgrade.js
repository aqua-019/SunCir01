// Brings a stored document up to the current schema. Schema 1 is the first and current one, so there is nothing to
// do yet: a later step that changes the document's shape adds a step here (1 -> 2, ...) and keeps every published
// version readable. A document of a schema this code does not know comes back as it is, and the validator refuses it.

import { SCHEMA } from './spec.js';

export function upgrade(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return doc;
  if (doc.schema === SCHEMA) return doc;
  return doc;
}
