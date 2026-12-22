// Reads the page templates in site/templates/ once per process. Server only: site/templates/ is outside public/,
// so the templates are never served as files. vercel.json lists them in api/page.js's includeFiles so they are in
// the function's bundle.
//
// From step 43 their comments are taken out as they are read (withoutComments), so no page carries one. What the
// renderer looks for stays: the marks of the switch blocks, <!--sc:water--> and the like (switchBlocks in render.js),
// which it takes out itself. The spaces stay too: between two words or two links a space can show.

import { readFileSync } from 'node:fs';
import { SECTION_TYPES, LIBRARY_TYPES } from './spec.js';

const DIR = new URL('../../site/templates/', import.meta.url);
let cached = null;

function read(name) {
  return readFileSync(new URL(name, DIR), 'utf8');
}

// A template without its comments: HTML's, but for the switch blocks' marks, and those inside a <style>. A comment
// alone on its lines goes with them.
const STYLE = /(<style[^>]*>)([\s\S]*?)(<\/style>)/g;
const HTML_COMMENT = /<!--(?!\/?sc:)[\s\S]*?-->/;
const CSS_COMMENT = /\/\*[\s\S]*?\*\//;
const alone = (comment) => new RegExp(`^[ \\t]*(?:${comment.source}[ \\t]*)+\\n|${comment.source}`, 'gm');
export function withoutComments(tpl) {
  return tpl.replace(alone(HTML_COMMENT), '')
    .replace(STYLE, (m, open, css, close) => open + css.replace(alone(CSS_COMMENT), '').replace(/\n{2,}/g, '\n') + close);
}

// Every template, each as `text` gives it.
function every(text) {
  const sections = {};
  for (const type of SECTION_TYPES.concat(LIBRARY_TYPES)) sections[type] = text('sections/' + type + '.html');
  return {
    home: text('home.html'),
    gallery: text('gallery.html'),
    pay: text('pay.html'),
    header: text('header.html'),
    footer: text('footer.html'),
    // Step 20: the portal's page, drawn as it is (no site document), with its files tagged.
    admin: text('admin.html'),
    sections,
  };
}

// The templates as they are written, comments and all.
export const readTemplates = () => every(read);

export function loadTemplates() {
  if (!cached) cached = every((name) => withoutComments(read(name)));
  return cached;
}
