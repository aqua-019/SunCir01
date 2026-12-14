// The site document's words as HTML: escaping, the rich-text marks, targets, placeholders, plurals and hiding links to
// sections not drawn. The one copy is public/shared/rich.js (step 19), which the browser loads as it is; lib/ imports
// it from here.
export { escText, escAttr, safeHref, parse, text, rich, fill, placeholders, pick, hideLinks } from '../../public/shared/rich.js';
