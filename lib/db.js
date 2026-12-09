// The one server-side Supabase client, built from the environment with the secret key.
// Server only: imported by /api functions and scripts, never by anything under public/.
// The secret key bypasses Row Level Security, so it must never reach a browser.

import { createClient } from '@supabase/supabase-js';

if (typeof window !== 'undefined') {
  throw new Error('lib/db.js is server-only. Browser code calls /api instead.');
}

const REQUIRED = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY'];

let client;

// Built on first use, so a missing variable fails inside the request that needs it,
// where the caller can turn it into a plain error response.
export function db() {
  if (client) return client;
  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length) {
    const many = missing.length > 1;
    const err = new Error(
      `Supabase is not configured: ${missing.join(' and ')} ${many ? 'are' : 'is'} not set. ` +
        `Add ${many ? 'them' : 'it'} to the Vercel project's environment variables for this environment.`
    );
    err.code = 'db_not_configured';
    throw err;
  }
  client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
