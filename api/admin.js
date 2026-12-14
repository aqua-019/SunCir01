// /api/admin/<route>: the team portal. One function for every portal route, so the deployment stays well inside the
// Hobby plan's 12 functions.
//
// vercel.json rewrites /api/admin/<anything> to /api/admin?route=<anything>. lib/admin/router.js reads that
// parameter, or the path itself if the rewrite passed the original URL through, and dispatches through the table in
// lib/admin/routes.js to its handlers in lib/admin/handlers/. See docs/portal.md for the routes, the cookies and the
// roles.

import { handleAdmin, defaultDeps } from '../lib/admin/router.js';

export default {
  async fetch(request) {
    return handleAdmin(request, defaultDeps());
  },
};
