// For tests that run a page's classic scripts in a vm: window.SCSITE as the browser has it on that page, read from
// the default document's data block, the one lib/site/render.js puts in <script id="sc-site">.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { siteData } from '../lib/site/render.js';
import { defaultDocument } from '../lib/site/default.js';

// The globals the shared modules (public/shared/, step 19) set in a browser, made the way a page makes them: each file
// imported afresh (a query of its own) with a window present, so its last line runs. { SCRULES, SCRICH, SCPHOTO, SCSOCIAL,
// SCPODCAST, SCSUNSET, SCSUN, SCBTC }.
let fresh = 0;
export async function sharedGlobals() {
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'window'), saved = globalThis.window;
  globalThis.window = {};
  try {
    fresh += 1;
    await import(new URL(`../public/shared/rules.js?browser=${fresh}`, import.meta.url));
    await import(new URL(`../public/shared/rich.js?browser=${fresh}`, import.meta.url));
    await import(new URL(`../public/shared/photos.js?browser=${fresh}`, import.meta.url));
    await import(new URL(`../public/shared/social.js?browser=${fresh}`, import.meta.url));
    await import(new URL(`../public/shared/podcast.js?browser=${fresh}`, import.meta.url));
    await import(new URL(`../public/shared/sunset.js?browser=${fresh}`, import.meta.url));
    await import(new URL(`../public/shared/sun.js?browser=${fresh}`, import.meta.url));
    await import(new URL(`../public/shared/bitcoin.js?browser=${fresh}`, import.meta.url));
    return globalThis.window;
  } finally {
    if (had) globalThis.window = saved; else delete globalThis.window;
  }
}
export const SHARED = await sharedGlobals();

// A window with the shared globals, as site.js and the page's other scripts find it.
export function pageWindow(extra = {}) {
  return { SCRULES: SHARED.SCRULES, SCRICH: SHARED.SCRICH, SCPHOTO: SHARED.SCPHOTO, SCSOCIAL: SHARED.SCSOCIAL, SCPODCAST: SHARED.SCPODCAST, SCSUNSET: SHARED.SCSUNSET, SCSUN: SHARED.SCSUN, SCBTC: SHARED.SCBTC, ...extra };
}

export function siteWindow(page, doc = defaultDocument()) {
  const window = pageWindow();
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
