// Supabase Auth for the portal. Server only.
//
// Two kinds of client, never mixed:
//   * sessionClient(): a new client for every call that signs in, refreshes or checks a person's token. It is built
//     with the publishable key (or the legacy anon key), stores no session and never refreshes on its own, and it is
//     dropped when the call returns. Signing in changes what a supabase-js client sends on later calls, so a shared
//     client would carry one person's session into the next request.
//   * db() from lib/db.js: the shared secret-key client. Here it is used only for auth.admin.*, which is stateless:
//     every call names the user or passes the token it acts on.
//
// Why the publishable key for sessionClient(): signing in, refreshing and reading /user are what a browser does with
// that key, and the key grants nothing beyond them. If it were ever misused for a database call, Row Level Security
// with no policies would refuse it. The secret key bypasses RLS, so it stays on the one client that needs it.
// SUPABASE_ANON_KEY (the legacy JWT key for the same role) is the fallback; both are set by the Supabase integration.
//
// The calls follow the supabase-js 2.120 reference and the Auth server source (checked Dec 9, 2026):
//   signInWithPassword       POST /token?grant_type=password
//   refreshSession           POST /token?grant_type=refresh_token. A refresh token can be used again within the reuse
//                            interval (10 s by default), and its direct parent is always answered with the current
//                            token, so two requests that refresh at once both succeed.
//   getUser(jwt)             GET /user. Refuses an expired or badly signed token, a token whose session was revoked
//                            (session_not_found) and, on current Auth versions, a banned user.
//   admin.signOut(jwt, s)    POST /logout?scope=local|global|others with that person's access token.
//   admin.updateUserById     PUT /admin/users/:id. A new password ends every session of that user (the Auth server
//                            deletes them); ban_duration stops sign-in and refresh but deletes no session by itself.
//   admin.createUser         POST /admin/users with email_confirm: true. Sends no email.
//
// Every function answers { ok: true, ... } or { ok: false, error: { kind, code, status } } and never throws:
//   kind 'rejected'     Auth said no: wrong password, expired or revoked token, banned, a refused password
//   kind 'unavailable'  Auth could not be asked: not configured, network, a 5xx, or Auth's own rate limit
// Nothing here logs. Callers log codes only.

import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { db } from '../db.js';

const LIST_PAGE = 1000;
const LIST_PAGES_MAX = 20;
export const BAN_FOREVER = '876000h'; // 100 years, the value the Supabase reference uses

// The settings sessionClient() needs. missing names the variables to add, empty when none.
export function authConfig(env = process.env) {
  const url = String(env.SUPABASE_URL ?? '').trim();
  const key = String(env.SUPABASE_PUBLISHABLE_KEY ?? '').trim() || String(env.SUPABASE_ANON_KEY ?? '').trim();
  const missing = [];
  if (!url) missing.push('SUPABASE_URL');
  if (!key) missing.push('SUPABASE_PUBLISHABLE_KEY');
  return { url, key, missing };
}

export function classifyAuthError(error) {
  const status = Number(error?.status) || 0;
  const code = typeof error?.code === 'string' && error.code ? error.code : String(error?.name || 'error');
  if (code === 'auth_not_configured' || code === 'db_not_configured') return { kind: 'unavailable', code, status };
  if (error?.name === 'AuthRetryableFetchError' || status === 0 || status === 429 || status >= 500) {
    return { kind: 'unavailable', code: code === 'error' ? 'auth_unreachable' : code, status };
  }
  return { kind: 'rejected', code, status, reasons: Array.isArray(error?.reasons) ? error.reasons.map(String) : undefined };
}

const fail = (error) => ({ ok: false, error: classifyAuthError(error) });

// A random password nobody will ever know, for someone who is leaving.
export function unknowablePassword() {
  return randomBytes(36).toString('base64url'); // 48 characters
}

export function supabaseAuth(env = process.env) {
  function sessionClient() {
    const c = authConfig(env);
    if (c.missing.length) {
      throw Object.assign(new Error(`Supabase Auth is not configured: ${c.missing.join(' and ')} missing.`), { code: 'auth_not_configured' });
    }
    return createClient(c.url, c.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  async function guard(fn) {
    try {
      return await fn();
    } catch (err) {
      return fail(err);
    }
  }

  return {
    config: () => authConfig(env),

    // { ok, user, session }
    signIn: (email, password) => guard(async () => {
      const { data, error } = await sessionClient().auth.signInWithPassword({ email, password });
      if (error) return fail(error);
      if (!data?.session || !data?.user) return fail({ code: 'no_session', status: 500 });
      return { ok: true, user: data.user, session: data.session };
    }),

    // { ok, user, session }
    refresh: (refreshToken) => guard(async () => {
      const { data, error } = await sessionClient().auth.refreshSession({ refresh_token: refreshToken });
      if (error) return fail(error);
      if (!data?.session || !data?.user) return fail({ code: 'no_session', status: 401 });
      return { ok: true, user: data.user, session: data.session };
    }),

    // { ok, user }
    getUser: (accessToken) => guard(async () => {
      const { data, error } = await sessionClient().auth.getUser(accessToken);
      if (error) return fail(error);
      if (!data?.user) return fail({ code: 'user_not_found', status: 401 });
      return { ok: true, user: data.user };
    }),

    // scope: 'local' (this session), 'global' (every session of that person) or 'others'
    signOut: (accessToken, scope) => guard(async () => {
      const { error } = await db().auth.admin.signOut(accessToken, scope);
      return error ? fail(error) : { ok: true };
    }),

    // { ok, user }. Never sends an email.
    createUser: ({ email, password }) => guard(async () => {
      const { data, error } = await db().auth.admin.createUser({ email, password, email_confirm: true });
      if (error) return fail(error);
      return { ok: true, user: data.user };
    }),

    // attributes: { password, ban_duration }. { ok, user }
    updateUser: (userId, attributes) => guard(async () => {
      const { data, error } = await db().auth.admin.updateUserById(userId, attributes);
      if (error) return fail(error);
      return { ok: true, user: data.user };
    }),

    // { ok, userId } with userId null when no user has that address. Auth holds only the team, so this is short.
    findUserIdByEmail: (email) => guard(async () => {
      const want = String(email).trim().toLowerCase();
      for (let page = 1; page <= LIST_PAGES_MAX; page++) {
        const { data, error } = await db().auth.admin.listUsers({ page, perPage: LIST_PAGE });
        if (error) return fail(error);
        const users = data?.users || [];
        const hit = users.find((u) => String(u.email ?? '').trim().toLowerCase() === want);
        if (hit) return { ok: true, userId: hit.id };
        if (users.length < LIST_PAGE) break;
      }
      return { ok: true, userId: null };
    }),
  };
}
