// The two portal cookies. Pure: no I/O.
//
//   __Host-sc-access    the Supabase access token (a JWT). Lives as long as the token: about an hour.
//   __Host-sc-refresh   the Supabase refresh token. Lives 30 days and is written again every time it is used.
//
// Both are HttpOnly (the page's scripts cannot read them), Secure, SameSite=Lax and Path=/. The __Host- prefix makes
// the browser refuse them unless they are Secure, have Path=/ and name no Domain, so no other subdomain can set or
// overwrite them. Their values are never logged or stored anywhere else.

export const ACCESS_COOKIE = '__Host-sc-access';
export const REFRESH_COOKIE = '__Host-sc-refresh';
export const REFRESH_MAX_AGE = 30 * 24 * 60 * 60; // 30 days, in seconds
export const ACCESS_MAX_AGE_DEFAULT = 3600;
const ACCESS_MAX_AGE_LIMITS = [60, 24 * 60 * 60];

// Cookie header -> { name: value }. The first cookie of a name wins. A value that is not valid percent-encoding is
// kept as it is.
export function readCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    const name = part.slice(0, eq).trim();
    if (!name || Object.hasOwn(out, name)) continue;
    let value = part.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) value = value.slice(1, -1);
    try {
      value = decodeURIComponent(value);
    } catch {
      // leave it as sent
    }
    out[name] = value;
  }
  return out;
}

// The tokens the request carries. Empty strings count as missing.
export function sessionFromCookies(header) {
  const c = readCookies(header);
  return { access: c[ACCESS_COOKIE] || null, refresh: c[REFRESH_COOKIE] || null };
}

export function serializeCookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${Math.max(0, Math.floor(maxAge))}; HttpOnly; Secure; SameSite=Lax`;
}

function accessMaxAge(expiresIn) {
  const s = Number(expiresIn);
  if (!Number.isFinite(s) || s <= 0) return ACCESS_MAX_AGE_DEFAULT;
  return Math.min(ACCESS_MAX_AGE_LIMITS[1], Math.max(ACCESS_MAX_AGE_LIMITS[0], Math.floor(s)));
}

// Set-Cookie values for a Supabase session { access_token, refresh_token, expires_in }.
export function sessionCookies(session) {
  return [
    serializeCookie(ACCESS_COOKIE, session.access_token, accessMaxAge(session.expires_in)),
    serializeCookie(REFRESH_COOKIE, session.refresh_token, REFRESH_MAX_AGE),
  ];
}

// Set-Cookie values that remove both cookies.
export function clearedCookies() {
  return [serializeCookie(ACCESS_COOKIE, '', 0), serializeCookie(REFRESH_COOKIE, '', 0)];
}
