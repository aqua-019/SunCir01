// scripts/local-stack.mjs, step 19: the stack's ports are checked before it starts, and again if starting fails;
// what holds one is said when it can be told. No Docker here: the shell, the port probe and the start are stand-ins,
// except one real listener for the probe itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { stackPorts, portFree, holderOf, takenText, takenPorts, start } from '../scripts/local-stack.mjs';

const PORTS = [{ port: 54321, what: 'the REST API and Auth gateway' }, { port: 54322, what: 'the database' }];

test('the ports are [api] port and [db] port in supabase/config.toml', () => {
  assert.deepEqual(stackPorts(), PORTS);
  assert.deepEqual(stackPorts('[api]\nport = 1\n[db]\nport = 2\nshadow_port = 3\n[studio]\nport = 4\n'),
    [{ port: 1, what: PORTS[0].what }, { port: 2, what: PORTS[1].what }]);
});

test('a port something listens on is not free; once it stops, it is', async () => {
  const srv = createServer();
  await new Promise((r) => srv.listen({ port: 0, host: '0.0.0.0' }, r));
  const { port } = srv.address();
  assert.equal(await portFree(port), false);
  await new Promise((r) => srv.close(r));
  assert.equal(await portFree(port), true);
});

test('what holds a port: a Docker container (this stack\'s or another), a listener, a connection, or nothing known', () => {
  const sh = (out) => (cmd) => out[cmd] || '';
  assert.deepEqual(holderOf(54322, sh({ docker: 'supabase_db_suncir01\t0.0.0.0:54322->5432/tcp\n' })), { kind: 'container', name: 'supabase_db_suncir01', ours: true });
  assert.deepEqual(holderOf(54322, sh({ docker: 'other\t0.0.0.0:5432->5432/tcp\npg\t0.0.0.0:54322->5432/tcp\n' })), { kind: 'container', name: 'pg', ours: false });
  assert.deepEqual(holderOf(54322, sh({ ss: 'LISTEN 0 244 0.0.0.0:54322 0.0.0.0:* users:(("postgres",pid=812,fd=6))\n' })),
    { kind: 'listener', state: 'LISTEN', program: 'postgres (pid 812)' });
  assert.deepEqual(holderOf(54322, sh({ ss: 'ESTAB 0 0 10.1.0.4:54322 3.5.1.9:443 users:(("supabase",pid=90,fd=12))\n' })),
    { kind: 'connection', state: 'ESTAB', program: 'supabase (pid 90)' });
  assert.deepEqual(holderOf(54322, sh({ ss: 'TIME-WAIT 0 0 10.1.0.4:54322 3.5.1.9:443\n' })), { kind: 'connection', state: 'TIME-WAIT', program: null });
  assert.deepEqual(holderOf(54322, sh({ lsof: 'COMMAND PID USER FD TYPE DEVICE SIZE/OFF NODE NAME\ncom.docke 501 me 120u IPv6 0x1 0t0 TCP *:54322 (LISTEN)\n' })),
    { kind: 'listener', state: 'LISTEN', program: 'com.docke (pid 501)' });
  assert.equal(holderOf(54322, sh({})), null);
});

test('the message names the port, what it is for, and what holds it', () => {
  assert.equal(takenText(PORTS[1], { kind: 'container', name: 'pg' }),
    'local-stack: port 54322 (the database) is taken by the Docker container "pg". Stop it (docker stop pg), or change its port in supabase/config.toml.');
  assert.equal(takenText(PORTS[1], { kind: 'listener', state: 'LISTEN', program: 'postgres (pid 812)' }),
    'local-stack: port 54322 (the database) is taken by postgres (pid 812), listening on it. Stop it, or change its port in supabase/config.toml.');
  assert.equal(takenText(PORTS[1], { kind: 'connection', state: 'ESTAB', program: 'supabase (pid 90)' }),
    'local-stack: port 54322 (the database) is taken as the local end of a connection (supabase (pid 90), ESTAB). That is usually free again within a minute.');
  assert.equal(takenText(PORTS[0], null),
    'local-stack: port 54321 (the REST API and Auth gateway) is taken, by something this script cannot name. Free it, or change its port in supabase/config.toml.');
});

function quiet(fn) {
  const lines = [];
  const was = console.error;
  console.error = (...a) => lines.push(a.join(' '));
  return Promise.resolve().then(fn).finally(() => { console.error = was; }).then((v) => ({ v, lines }));
}

test('this project\'s own stack already running is not a clash', async () => {
  const taken = await takenPorts({ ports: PORTS, free: async () => false, holder: () => ({ kind: 'container', name: 'supabase_db_suncir01', ours: true }) });
  assert.deepEqual(taken, []);
});

test('a container or a listener on a port: the stack does not start, and the message says why', async () => {
  let starts = 0;
  const { v, lines } = await quiet(() => start({
    ports: PORTS, free: async (p) => p !== 54322, holder: () => ({ kind: 'listener', state: 'LISTEN', program: 'postgres (pid 812)' }),
    sleep: async () => {}, startOnce: () => { starts += 1; return true; },
  }));
  assert.equal(v, false);
  assert.equal(starts, 0);
  assert.deepEqual(lines, ['local-stack: port 54322 (the database) is taken by postgres (pid 812), listening on it. Stop it, or change its port in supabase/config.toml.']);
});

test('start fails with a port held by a connection: said, then tried once more; a second failure is final', async () => {
  let starts = 0;
  let held = false;
  const waits = [];
  const run = (results) => quiet(() => start({
    ports: PORTS, free: async (p) => !(held && p === 54322), holder: () => ({ kind: 'connection', state: 'ESTAB', program: null }),
    sleep: async (ms) => { waits.push(ms); held = false; },
    startOnce: () => { const ok = results[starts]; starts += 1; held = !ok; return ok; },
  }));
  let { v, lines } = await run([false, true]);
  assert.equal(v, true);
  assert.equal(starts, 2);
  assert.deepEqual(lines, [
    'local-stack: port 54322 (the database) is taken as the local end of a connection (ESTAB). That is usually free again within a minute.',
    'local-stack: trying supabase start once more.']);
  assert.deepEqual(waits, [15000]);
  starts = 0;
  ({ v } = await run([false, false]));
  assert.equal(v, false);
  assert.equal(starts, 2, 'never a third time');
});
