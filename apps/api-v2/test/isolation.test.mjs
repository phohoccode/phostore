import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { createApi } from '../../api/dist/server.js';
import pino from 'pino';
import { createApiV2 } from '../dist/bootstrap.js';
import { verifyV1Preserved, root } from './verify-v1-preserved.mjs';

test('all V1 source, runtime configuration, existing scripts and locked dependencies are unchanged', () => {
  assert(verifyV1Preserved().oldDependencyGraphUnchanged);
});

test('two independent HTTP apps coexist; closing/restarting V2 never changes V1 route tree or availability', async (t) => {
  const v1 = createApi({ logger: pino({ level: 'silent' }) });
  t.after(() => v1.close());
  const baseline = await v1.listen({ port: 0, host: '127.0.0.1' });
  const tree = v1.printRoutes();
  let runtime = await createApiV2({ APP_ENV: 'test', API_V2_LOG_LEVEL: 'silent' });
  t.after(() => runtime.app.close());
  await runtime.app.listen(0, '127.0.0.1');
  const v2 = await runtime.app.getUrl();
  assert.equal((await fetch(baseline + '/health')).status, 200);
  assert.equal((await fetch(baseline + '/api/v2/health')).status, 404);
  assert.equal((await fetch(v2 + '/api/v2/health')).status, 200);
  assert.equal((await fetch(v2 + '/health')).status, 404);
  await runtime.app.close();
  assert.equal((await fetch(baseline + '/health')).status, 200);
  assert.equal((await fetch(baseline + '/admin/settings')).status, 401);
  runtime = await createApiV2({ APP_ENV: 'test', API_V2_LOG_LEVEL: 'silent' });
  await runtime.app.listen(0, '127.0.0.1');
  assert.equal((await fetch((await runtime.app.getUrl()) + '/api/v2/health')).status, 200);
  assert.equal(v1.printRoutes(), tree);
});

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function cleanEnv() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      /^(path|systemroot|windir|temp|tmp|userprofile|appdata|localappdata|comspec)$/i.test(key),
    ),
  );
}
async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const ended = once(child, 'exit');
  child.kill('SIGTERM');
  await Promise.race([ended, delay(5000)]);
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL');
    await ended;
  }
}
async function waitFor(url, child) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('FIXTURE_EXITED');
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(500) })).ok) return;
    } catch {
      /* local server starting */
    }
    await delay(100);
  }
  throw new Error('FIXTURE_NOT_READY');
}

test('real V1/V2 entrypoints listen separately and V1 works after V2 process exits', async (t) => {
  const port1 = await freePort(),
    port2 = await freePort();
  let logs = '';
  const launch = (script, env) => {
    const child = spawn(process.execPath, [script], {
      cwd: root,
      env: { ...cleanEnv(), ...env },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (chunk) => {
      logs += chunk;
    });
    child.stderr.on('data', (chunk) => {
      logs += chunk;
    });
    t.after(() => stop(child));
    return child;
  };
  const v1 = launch('apps/api/dist/index.js', {
    ENV_FILE: root + '/.qa-artifacts/api-v2/nonexistent-env',
    NODE_ENV: 'test',
    APP_ENV: 'test',
    API_HOST: '127.0.0.1',
    API_PORT: String(port1),
    PAYMENT_RUNTIME_MODE: 'disabled',
    PURCHASE_RUNTIME_MODE: 'disabled',
    BOT_POLLING_ENABLED: 'false',
    ADMIN_BOOTSTRAP_ENABLED: 'false',
    INTEGRATION_MODE: 'offline',
  });
  const base1 = `http://127.0.0.1:${port1}`;
  await waitFor(base1 + '/health', v1);
  const v2 = launch('apps/api-v2/dist/main.js', {
    NODE_ENV: 'test',
    APP_ENV: 'test',
    API_V2_PORT: String(port2),
    API_V2_LOG_LEVEL: 'info',
  });
  const base2 = `http://127.0.0.1:${port2}`;
  await waitFor(base2 + '/api/v2/health', v2);
  assert.equal((await fetch(base1 + '/api/v2/health')).status, 404);
  assert.equal((await fetch(base2 + '/api/v2/ready')).status, 503);
  await stop(v2);
  assert.equal((await fetch(base1 + '/health')).status, 200);
  assert.equal(v1.exitCode, null);
  assert.doesNotMatch(
    logs,
    /Bearer|postgres(?:ql)?:\/\/|supplier\.purchase|payos\.create|telegram\.send/,
  );
});

test('startup configuration errors never print a supplied connection string or secret', () => {
  let output = '';
  try {
    execFileSync(process.execPath, ['apps/api-v2/dist/main.js'], {
      cwd: root,
      env: { ...cleanEnv(), DATABASE_URL: 'postgresql://private:fixture-secret@remote.example/db' },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert.fail('must fail');
  } catch (error) {
    assert.equal(error.status, 1);
    output = String(error.stdout) + String(error.stderr);
  }
  assert.match(output, /API_V2_STARTUP_FAILED/);
  assert.doesNotMatch(output, /fixture-secret|private|remote\.example|postgres/);
});
