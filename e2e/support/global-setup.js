// Before every run: the local database gets the test data afresh (scripts/test-seed.mjs), with new passwords for the
// two accounts in .env.test. SC_SKIP_SEED=1 skips it, for a quick re-run of one file on data you trust.
import { join } from 'node:path';
import { loadEnvFile } from '../../scripts/env-file.mjs';

export default async function globalSetup() {
  loadEnvFile(join(import.meta.dirname, '../../.env.test'));
  if (process.env.SC_SKIP_SEED === '1') return;
  const { seed } = await import('../../scripts/test-seed.mjs');
  await seed({ log: { info: () => {} } });
}
