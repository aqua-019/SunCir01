// GET /api/page?p=home|gallery|pay: the public pages, drawn on the server from the published site document.
// vercel.json rewrites /, /gallery and /pay here; the work is in lib/site/page.js.

import { handlePage } from '../lib/site/page.js';

export default {
  fetch: (request) => handlePage(request),
};
