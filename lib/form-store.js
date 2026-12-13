// The database reads for which site version a form is sent from (step 15): lib/forms.js resolveFormVersion takes them.
// Server only. Nothing about the visitor goes in or out.

import { db } from './db.js';

const TIMEOUT_MS = 8000;

// site_form_version(p_number), migration 0011: an ever-published version's { number, doc, published_at, live_until },
// 0's { number: 0, doc: null, live_until }, or null. null as the number means the version live now.
export async function readFormVersion(number) {
  const { data, error } = await db()
    .rpc('site_form_version', { p_number: number ?? null })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return data && typeof data === 'object' ? data : null;
}

// Whether a version has this number at all (a draft or a version never published, when site_form_version said null).
export async function versionExists(number) {
  const { data, error } = await db()
    .from('site_versions')
    .select('number')
    .eq('number', number)
    .maybeSingle()
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw error;
  return !!data;
}
