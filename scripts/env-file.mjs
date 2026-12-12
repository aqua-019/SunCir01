// Reads a .env file (KEY=value lines, # comments, optional quotes) into process.env, without overwriting a variable
// that is already set. Never prints a value. Used by the local stack, the test seed, the dev server and the tests.
// Missing file: nothing happens.

import { readFileSync, writeFileSync } from 'node:fs';

export function parseEnv(text) {
  const out = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

export function readEnvFile(file) {
  try {
    return parseEnv(readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

export function loadEnvFile(file, env = process.env) {
  const values = readEnvFile(file);
  for (const [k, v] of Object.entries(values)) if (env[k] === undefined) env[k] = v;
  return values;
}

// Merges values into the file, keeping its other lines. Written with mode 0600: it holds the test passwords.
export function updateEnvFile(file, values) {
  const merged = { ...readEnvFile(file), ...values };
  const body = Object.entries(merged).map(([k, v]) => `${k}=${JSON.stringify(String(v))}`).join('\n');
  writeFileSync(file, `# Written by scripts/local-stack.mjs and scripts/test-seed.mjs. Git-ignored; never commit it.\n${body}\n`, { mode: 0o600 });
}
