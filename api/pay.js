// Every /api/pay/<route>: info, start, capture (the pay page) and webhook (PayPal). One function for all four, behind
// the vercel.json rewrite /api/pay/:path* -> /api/pay?route=:path*. See lib/pay/router.js and lib/pay/routes.js.

import { handlePay, payDeps } from '../lib/pay/router.js';

export default {
  async fetch(request) {
    return handlePay(request, payDeps());
  },
};
