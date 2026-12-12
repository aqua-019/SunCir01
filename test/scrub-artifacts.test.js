// scripts/scrub-artifacts.mjs: what CI runs on a failed run's reports and traces before it uploads them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { secretValues, scrubBuffer, scrub, TEMP_PASSWORD } from '../scripts/scrub-artifacts.mjs';

const hasZip = spawnSync('zip', ['-v']).status === 0 && spawnSync('unzip', ['-v']).status === 0;
const PASSWORD = 'tide Qm3xZ0aLp9 pier';
const values = secretValues({
  env: { SC_OWNER_PASSWORD: PASSWORD, SUPABASE_SECRET_KEY: 'sb_secret_abcdefgh12345678', SC_OWNER_EMAIL: 'owner@example.com', SUPABASE_URL: 'http://127.0.0.1:54321' },
  extra: ['harbour short', 'tiny'],
});

test('only values whose names say password, key or secret, and those listed by the journeys, are taken out', () => {
  const as = values.map(String);
  assert.ok(as.includes(PASSWORD));
  assert.ok(as.includes('tide%20Qm3xZ0aLp9%20pier'));
  assert.ok(as.includes('tide+Qm3xZ0aLp9+pier'));
  assert.ok(as.includes('sb_secret_abcdefgh12345678'));
  assert.ok(as.includes('harbour short'));
  assert.ok(!as.includes('owner@example.com'));
  assert.ok(!as.includes('http://127.0.0.1:54321'));
  assert.ok(!as.includes('tiny'), 'too short to be a password');
});

test('a value and a temporary password become asterisks of the same length; a pass code stays', () => {
  const text = `{"email":"owner@example.com","password":"${PASSWORD}"} code 7K4M-XR9W-H3AY-M2FW pass SC-7K4M-XR9W-H3AY`;
  const buf = Buffer.from(text);
  assert.equal(scrubBuffer(buf, values), 2);
  const out = buf.toString();
  assert.equal(out.length, text.length);
  assert.ok(!out.includes(PASSWORD));
  assert.ok(!out.includes('7K4M-XR9W-H3AY-M2FW'));
  assert.ok(out.includes('SC-7K4M-XR9W-H3AY'));
  assert.ok(out.includes('owner@example.com'));
  TEMP_PASSWORD.lastIndex = 0;
  assert.ok(!TEMP_PASSWORD.test('a uuid 3f2a9c1e-77aa-4b1e-9c3d-0a1b2c3d4e5f'));
});

test('reports, zipped traces and the zip inside the HTML report are scrubbed', { skip: !hasZip && 'zip and unzip are not installed' }, () => {
  const root = mkdtempSync(join(tmpdir(), 'sc-scrub-test-'));
  try {
    const results = join(root, 'test-results', 'journeys', 'portal-team');
    const report = join(root, 'playwright-report', 'journeys');
    mkdirSync(results, { recursive: true });
    mkdirSync(join(report, 'data'), { recursive: true });
    writeFileSync(join(results, 'error-context.md'), `textbox "Current password": ${PASSWORD}`);

    // A trace: a zip of text files, the request body among them.
    const t = join(root, 'trace');
    mkdirSync(join(t, 'resources'), { recursive: true });
    writeFileSync(join(t, 'trace.network'), JSON.stringify({ postData: { text: JSON.stringify({ password: PASSWORD }) } }));
    writeFileSync(join(t, 'resources', 'abc.json'), `{"temporary_password":"7K4M-XR9W-H3AY-M2FW"}`);
    execFileSync('zip', ['-q', '-r', join(results, 'trace.zip'), '.'], { cwd: t });
    execFileSync('cp', [join(results, 'trace.zip'), join(report, 'data', 'f00.zip')]);

    // The HTML report keeps its own data as a base64 zip in index.html.
    const r = join(root, 'reportdata');
    mkdirSync(r);
    writeFileSync(join(r, 'report.json'), JSON.stringify({ steps: [{ title: `Fill "${PASSWORD}" getByLabel('New password')` }] }));
    execFileSync('zip', ['-q', '-r', join(root, 'r.zip'), '.'], { cwd: r });
    const b64 = readFileSync(join(root, 'r.zip')).toString('base64');
    writeFileSync(join(report, 'index.html'), `<script>window.playwrightReportBase64 = "data:application/zip;base64,${b64}";</script>`);

    const dirs = [join(root, 'test-results'), join(root, 'playwright-report')];
    const { replaced } = scrub({ dirs, values });
    assert.ok(replaced >= 5, `replaced ${replaced}`);

    const unpack = (zip) => {
      const d = mkdtempSync(join(tmpdir(), 'sc-unpack-'));
      execFileSync('unzip', ['-q', zip, '-d', d]);
      return execFileSync('cat', [...execFileSync('find', [d, '-type', 'f']).toString().trim().split('\n')]).toString();
    };
    assert.ok(!readFileSync(join(results, 'error-context.md'), 'utf8').includes(PASSWORD));
    for (const zip of [join(results, 'trace.zip'), join(report, 'data', 'f00.zip')]) {
      const all = unpack(zip);
      assert.ok(!all.includes(PASSWORD) && !all.includes('7K4M-XR9W-H3AY-M2FW'));
      assert.ok(all.includes('postData'), 'the rest of the trace stays');
    }
    const html = readFileSync(join(report, 'index.html'), 'utf8');
    const inner = /base64,([A-Za-z0-9+/=]+)/.exec(html)[1];
    writeFileSync(join(root, 'back.zip'), Buffer.from(inner, 'base64'));
    const back = unpack(join(root, 'back.zip'));
    assert.ok(!back.includes(PASSWORD));
    assert.ok(back.includes("getByLabel('New password')"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
