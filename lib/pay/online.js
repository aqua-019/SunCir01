// Whether a sign-up can be paid online at all (step 51): with PayPal, in bitcoin, or both. The pay link goes out for either.

import { paypalConfig, siteUrl, PAY_TOKEN } from '../paypal.js';
import { bitcoinConfig } from '../bitcoin/index.js';

export const payingOnline = (env = process.env) => paypalConfig(env).configured || bitcoinConfig(env).configured;

// The link an email carries: <SITE_URL>/pay#<pay token>. null unless paying online is on and SITE_URL is set.
export function payLink(token, env = process.env) {
  const site = payingOnline(env) ? siteUrl(env) : null;
  if (!site || !PAY_TOKEN.test(String(token ?? ''))) return null;
  return `${site}/pay#${token}`;
}
