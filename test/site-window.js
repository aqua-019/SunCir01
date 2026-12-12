// For tests that run a page's classic scripts in a vm: window.SCSITE as the browser has it on that page, read from
// the default document's data block, the one lib/site/render.js puts in <script id="sc-site">.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { siteData } from '../lib/site/render.js';
import { defaultDocument } from '../lib/site/default.js';

export function siteWindow(page, doc = defaultDocument()) {
  const window = {};
  const data = siteData(doc, page);
  const document = { getElementById: (id) => (id === 'sc-site' ? { textContent: data } : null), querySelector: () => null };
  vm.runInNewContext(readFileSync(new URL('../public/site.js', import.meta.url), 'utf8'), { window, document, console }, { filename: 'site.js' });
  return window;
}

// A page as the server draws it from the default document: what 0.2's public/*.html files were.
export async function renderedPage(page, doc = defaultDocument()) {
  const { render } = await import('../lib/site/render.js');
  const { loadTemplates } = await import('../lib/site/templates.js');
  return render(doc, page, { templates: loadTemplates() });
}
