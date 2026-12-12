// Stands in for the undici package inside @vercel/blob while the test fakes are on (see scripts/fakes.mjs): Blob's
// calls then go through the process's fetch, which the fakes wrap. The package does the same in a browser.
export const fetch = (...args) => globalThis.fetch(...args);
