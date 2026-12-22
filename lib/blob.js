// Vercel Blob: the settings, and the three things the portal asks of the store. Server only.
//
// The store is public: files are served from Blob's own CDN by URL, never through a function. The browser never
// holds a token and never loads a Blob library. For each file the server issues a presigned PUT URL scoped to one
// pathname, its content type and at most its declared size, and the browser PUTs the bytes to it. After the upload
// the server checks every file with head() before the row is saved as ready.
//
// The calls follow @vercel/blob 2.9.0 (its source and Vercel's Blob reference, checked December 10, 2026):
//   issueSignedToken({ pathname, operations: ['put'], validUntil, allowedContentTypes, maximumSizeInBytes, token })
//       POST https://vercel.com/api/blob/signed-token: a delegation token scoped to that one pathname, with a
//       per-issuance signing key. Needs the read-write token or OIDC; a client token is refused.
//   presignUrl(signed, { operation: 'put', access: 'public', pathname, validUntil, allowedContentTypes,
//                        maximumSizeInBytes, addRandomSuffix: false, allowOverwrite: true })
//       signs locally (HMAC, no request). The URL is https://vercel.com/api/blob/?pathname=...&vercel-blob-*; the
//       CDN enforces the content type, the size and the expiry, so the URL is safe to hand to the browser.
//   head(pathname, { token })   GET https://vercel.com/api/blob?url=...: { url, pathname, size, contentType, ... }.
//       BlobNotFoundError when the file is not there.
//   del(pathnames, { token })   POST https://vercel.com/api/blob/delete. Deleting a missing file succeeds. A deleted
//       file can be served from the CDN cache for up to a minute.
// Public files are served from https://<store id>.public.blob.vercel-storage.com/<pathname>. Blob takes a file's
// content type from its pathname's extension (.jpg image/jpeg, .mp4 video/mp4, .mov video/quicktime).
//
// Credentials: BLOB_READ_WRITE_TOKEN (vercel_blob_rw_<store id>_<secret>) when it is set, passed to every call.
// Otherwise, when BLOB_STORE_ID is set, the SDK's OIDC credentials: a store connected to a project in Vercel now
// gets BLOB_STORE_ID and OIDC by default, and a static token only when asked for. With neither, uploading is off.
//
// Logs carry codes only: never a token, a presigned URL, a pathname or a file name.

export const PUT_TTL_MS = 30 * 60 * 1000; // a presigned PUT URL lives 30 minutes: long enough for 100 MB on a slow phone
export const BLOB_HOST = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//;
export const DEFAULT_STORAGE_MB = 1000;
export const DEFAULT_VIDEO_MAX_MB = 100;
export const MB = 1000 * 1000; // the meter and the limits count in decimal megabytes, as Vercel's usage page does
// a store is "nearly full" from here: uploads that would pass it are refused (storage_full)
export const FULL_SHARE = 0.95;
// and the portal warns from here
export const WARN_SHARE = 0.8;

const RW_TOKEN = /^vercel_blob_rw_([a-z0-9]+)_[A-Za-z0-9]+$/i;
const STORE_ID = /^(store_)?[a-z0-9]+$/i;

const clean = (v) => String(v ?? '').trim();

// Whole megabytes from a setting: unset (or not a whole number) is the default, 0 is "no limit" (null).
function megabytes(value, fallback) {
  const s = clean(value);
  if (s === '') return fallback * MB;
  if (!/^\d{1,7}$/.test(s)) return fallback * MB;
  const n = Number(s);
  return n === 0 ? null : n * MB;
}

// { configured, auth: 'token' | 'oidc' | null, token, storageBytes, videoMaxBytes }. storageBytes null: no limit.
export function blobConfig(env = process.env) {
  const token = clean(env.BLOB_READ_WRITE_TOKEN);
  const storeId = clean(env.BLOB_STORE_ID);
  const auth = RW_TOKEN.test(token) ? 'token' : STORE_ID.test(storeId) ? 'oidc' : null;
  const video = megabytes(env.MEDIA_VIDEO_MAX_MB, DEFAULT_VIDEO_MAX_MB);
  return {
    configured: auth !== null,
    auth,
    token: auth === 'token' ? token : null,
    storageBytes: megabytes(env.MEDIA_STORAGE_MB, DEFAULT_STORAGE_MB),
    // 0 means "no limit" for storage only; a video always has a ceiling
    videoMaxBytes: video ?? DEFAULT_VIDEO_MAX_MB * MB,
  };
}

// The public addresses of files in the store, as Blob gives them: https://<store id>.public.blob.vercel-storage.com/...
// The store's id is in the token's name, or in BLOB_STORE_ID. [] when uploading is off.
export function publicUrls(pathnames, env = process.env) {
  const id = (RW_TOKEN.exec(clean(env.BLOB_READ_WRITE_TOKEN)) || [])[1]
    || (STORE_ID.test(clean(env.BLOB_STORE_ID)) ? clean(env.BLOB_STORE_ID).replace(/^store_/i, '') : '');
  return id ? pathnames.map((p) => `https://${id.toLowerCase()}.public.blob.vercel-storage.com/${p}`) : [];
}

// For GET /api/health: whether uploading is on. Never the token.
export function mediaHealth(env = process.env) {
  return { configured: blobConfig(env).configured };
}

// The code for a Blob SDK error, for logs and answers: the class name says it, never the message (which can hold a
// pathname).
export function blobErrorCode(err) {
  const name = err?.constructor?.name || err?.name || '';
  switch (name) {
    case 'BlobNotFoundError': return 'blob_not_found';
    case 'BlobServiceRateLimited': return 'blob_rate_limited';
    case 'BlobStoreSuspendedError': return 'blob_suspended';
    case 'BlobStoreNotFoundError': return 'blob_store_not_found';
    case 'BlobAccessError': return 'blob_access';
    case 'BlobContentTypeNotAllowedError': return 'blob_type_not_allowed';
    case 'BlobFileTooLargeError': return 'blob_too_large';
    case 'BlobServiceNotAvailable': return 'blob_unavailable';
    case 'BlobRequestAbortedError': return 'blob_aborted';
    case 'TimeoutError': case 'AbortError': return 'blob_timeout';
    default: return name.startsWith('Blob') ? 'blob_error' : 'blob_unavailable';
  }
}

// The store the portal uses: { presignPut, head, del }. Each call throws on failure with err.code set to a
// blobErrorCode. Tests pass their own stand-in with the same three functions instead.
export function vercelBlob(env = process.env, load = () => import('@vercel/blob')) {
  const config = blobConfig(env);
  const auth = () => (config.token ? { token: config.token } : {});
  const tagged = (err) => Object.assign(err instanceof Error ? err : new Error('blob'), { code: blobErrorCode(err) });

  return {
    configured: config.configured,

    // One presigned PUT URL for one pathname, its content type and at most `size` bytes. Answers { url, valid_until }.
    async presignPut(pathname, { type, size, now = Date.now() }) {
      try {
        const sdk = await load();
        const validUntil = now + PUT_TTL_MS;
        const signed = await sdk.issueSignedToken({
          pathname, operations: ['put'], validUntil, allowedContentTypes: [type], maximumSizeInBytes: size,
          abortSignal: AbortSignal.timeout(10000), ...auth(),
        });
        const { presignedUrl } = await sdk.presignUrl(signed, {
          operation: 'put', access: 'public', pathname, validUntil, allowedContentTypes: [type],
          // The pathname is this row's own and unguessable, so a second try may replace a file a first try left
          // half done (the main file there, the thumbnail not).
          maximumSizeInBytes: size, addRandomSuffix: false, allowOverwrite: true,
        });
        return { url: presignedUrl, valid_until: new Date(Math.min(validUntil, signed.validUntil || validUntil)).toISOString() };
      } catch (err) {
        throw tagged(err);
      }
    },

    // { url, pathname, size, contentType } of a file in the store, or null when it is not there.
    async head(pathname) {
      try {
        const sdk = await load();
        const h = await sdk.head(pathname, { abortSignal: AbortSignal.timeout(10000), ...auth() });
        return { url: h.url, pathname: h.pathname, size: h.size, contentType: h.contentType };
      } catch (err) {
        if (blobErrorCode(err) === 'blob_not_found') return null;
        throw tagged(err);
      }
    },

    // Deletes files from the store; a file that is not there counts as deleted.
    async del(pathnames) {
      if (!pathnames.length) return;
      try {
        const sdk = await load();
        await sdk.del(pathnames, { abortSignal: AbortSignal.timeout(15000), ...auth() });
      } catch (err) {
        throw tagged(err);
      }
    },
  };
}
