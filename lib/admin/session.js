// Who is asking: the session check every signed-in portal request goes through. No I/O of its own: Auth is passed in.
//
//   1. No cookies: signed out.
//   2. An access token that has not expired is checked with the Auth server (getUser). That is the call that notices
//      a revoked session, so a signed-out or reset person is refused at once, not when the token runs out.
//   3. If the access token is missing, expired or refused, the refresh token is used once. A refresh answers with a
//      new session straight from the Auth server; its cookies go on the answer to this request.
//   4. If Auth cannot be reached, the answer is "unavailable", never "signed out", so a bad connection on the sand
//      does not throw anyone out.
//
// A refused session never clears the cookies. Two requests that arrive together with an expired token both refresh
// it, and the Auth server answers both (a refresh token can be reused within its reuse interval, and its direct parent
// always gets the current token). If one of them still failed, clearing cookies on its answer could erase the cookies
// the other had just renewed. So only sign-in, a refresh, a password change and sign-out ever write the cookies.

// The claims of a JWT, read without checking the signature. Used only to skip a pointless getUser call for a token
// that has plainly expired; nothing is trusted because of it.
export function readClaims(token) {
  const parts = String(token ?? '').split('.');
  if (parts.length !== 3) return null;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return claims && typeof claims === 'object' ? claims : null;
  } catch {
    return null;
  }
}

const LEEWAY_SECONDS = 10;

export function isExpired(token, nowMs = Date.now()) {
  const exp = Number(readClaims(token)?.exp);
  if (!Number.isFinite(exp)) return true;
  return exp <= nowMs / 1000 + LEEWAY_SECONDS;
}

// Codes from getUser for which a refresh cannot help: the session or the person is gone.
const FINAL = new Set(['session_not_found', 'user_not_found', 'user_banned']);

// tokens: { access, refresh } from the cookies.
// Answers one of:
//   { ok: true, user, accessToken, session }   session is the new Supabase session when this call refreshed, else null
//   { ok: false, unavailable: true, code }     Auth could not be asked
//   { ok: false, code }                        signed out: no session, or Auth refused it
export async function authenticate(tokens, auth, { now = Date.now } = {}) {
  const { access, refresh } = tokens || {};
  if (!access && !refresh) return { ok: false, code: 'no_session' };

  if (access && !isExpired(access, now())) {
    const r = await auth.getUser(access);
    if (r.ok) return { ok: true, user: r.user, accessToken: access, session: null };
    if (r.error.kind === 'unavailable') return { ok: false, unavailable: true, code: r.error.code };
    if (FINAL.has(r.error.code)) return { ok: false, code: r.error.code };
  }

  if (!refresh) return { ok: false, code: 'expired' };
  const r = await auth.refresh(refresh);
  if (r.ok) return { ok: true, user: r.user, accessToken: r.session.access_token, session: r.session };
  if (r.error.kind === 'unavailable') return { ok: false, unavailable: true, code: r.error.code };
  return { ok: false, code: r.error.code || 'refresh_refused' };
}
