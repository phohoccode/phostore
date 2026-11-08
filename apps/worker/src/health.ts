import { loadEnvFile, parseEnv } from '@sumistore/config';
import { readRuntimeHealth } from '@sumistore/database';
try {
  loadEnvFile();
  const env = parseEnv();
  const state = await readRuntimeHealth(
    'worker',
    Math.max(env.WORKER_HEARTBEAT_SECONDS * 3000, 10000),
  );
  if (
    env.PURCHASE_RUNTIME_MODE === 'live' &&
    (state.capabilities.purchase !== 'READY' || state.capabilities.delivery !== 'READY')
  )
    throw new Error();
  console.log(JSON.stringify(state));
} catch {
  console.log(JSON.stringify({ service: 'worker', status: 'NOT_READY' }));
  process.exitCode = 1;
}
