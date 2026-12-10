// The checks every portal POST passes before anything in it is read. Pure: no I/O.
//
// A POST must come from a page on this site. Browsers always send Origin on a POST from fetch, and a page on another
// site cannot set it to ours. Sec-Fetch-Site is the fallback when Origin is missing: only "same-origin" passes, and
// when it is present it must say same-origin even if Origin matched. Together with SameSite=Lax cookies and the JSON
// content type (which a plain HTML form cannot send), no other site can make a signed-in browser change anything.

import { isJsonType } from '../http.js';

// The origins this request could legitimately come from: the URL the function was called with, and the host the
// browser asked for (Vercel sets x-forwarded-host and x-forwarded-proto itself).
export function siteOrigins(request) {
  const out = new Set();
  try {
    out.add(new URL(request.url).origin.toLowerCase());
  } catch {
    // no usable URL
  }
  const first = (v) => String(v ?? '').split(',')[0].trim();
  const host = first(request.headers.get('x-forwarded-host')) || first(request.headers.get('host'));
  const proto = first(request.headers.get('x-forwarded-proto')) || 'https';
  if (host && /^https?$/i.test(proto)) out.add(`${proto}://${host}`.toLowerCase());
  return out;
}

export function isSameOrigin(request) {
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite != null && fetchSite.toLowerCase() !== 'same-origin') return false;
  const origin = request.headers.get('origin');
  if (origin != null && origin !== '') return siteOrigins(request).has(origin.toLowerCase());
  return fetchSite != null && fetchSite.toLowerCase() === 'same-origin';
}

export const CROSS_ORIGIN = 'This request did not come from the team portal on this site.';

// null when the POST may go on; otherwise { status, code, message } for the error answer. The pay routes pass their
// own wording for the refusal.
export function checkPost(request, crossOriginMessage = CROSS_ORIGIN) {
  if (!isSameOrigin(request)) {
    return { status: 403, code: 'cross_origin', message: crossOriginMessage };
  }
  if (!isJsonType(request.headers.get('content-type'))) {
    return { status: 415, code: 'not_json', message: 'Send the request as JSON (Content-Type: application/json).' };
  }
  return null;
}
