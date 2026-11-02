import { loadEnvFile, parseEnv } from '@sumistore/config';
import { createCatalogRuntime, scheduleCatalog } from './runtime.js';
if (!process.argv.includes('--live-read-only')) throw new Error('Consent flag required');
loadEnvFile();
const env = parseEnv();
const runtime = createCatalogRuntime();
if (!runtime.sync || env.CATALOG_SYNC_INTERVAL_SECONDS < 300) {
  await runtime.close();
  throw new Error('Scheduler requires configured sync and interval >=300');
}
const stop = scheduleCatalog(runtime.sync, env.CATALOG_SYNC_INTERVAL_SECONDS, (code) =>
  console.error(JSON.stringify({ code })),
);
console.log(
  JSON.stringify({
    status: 'scheduler_started',
    intervalSeconds: env.CATALOG_SYNC_INTERVAL_SECONDS,
  }),
);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    stop();
    void runtime.close();
  });
