// Reads the page templates in site/templates/ once per process. Server only: site/templates/ is outside public/,
// so the templates are never served as files. vercel.json lists them in api/page.js's includeFiles so they are in
// the function's bundle.

import { readFileSync } from 'node:fs';
import { SECTION_TYPES, LIBRARY_TYPES } from './spec.js';

const DIR = new URL('../../site/templates/', import.meta.url);
let cached = null;

function read(name) {
  return readFileSync(new URL(name, DIR), 'utf8');
}

export function loadTemplates() {
  if (cached) return cached;
  const sections = {};
  for (const type of SECTION_TYPES.concat(LIBRARY_TYPES)) sections[type] = read('sections/' + type + '.html');
  cached = {
    home: read('home.html'),
    gallery: read('gallery.html'),
    pay: read('pay.html'),
    header: read('header.html'),
    footer: read('footer.html'),
    // Step 20: the portal's page, drawn as it is (no site document), with its files tagged.
    admin: read('admin.html'),
    sections,
  };
  return cached;
}
