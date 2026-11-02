import { loadEnvFile } from '@sumistore/config';
import { createCatalogRuntime } from './runtime.js';
const args = process.argv.slice(2);
if (!args.includes('--live-read-only')) {
  console.error('blocked_missing_consent_flag');
  process.exitCode = 2;
} else {
  loadEnvFile();
  let runtime: ReturnType<typeof createCatalogRuntime> | undefined;
  try {
    runtime = createCatalogRuntime();
    if (!runtime.sync) throw new Error('sync_disabled');
    const productArg = args.find((a) => a.startsWith('--product='));
    const id = await runtime.sync.start(
      productArg
        ? { kind: 'PRODUCT', productId: productArg.slice(10) }
        : { kind: args.includes('--balance') ? 'BALANCE' : 'FULL' },
      'operator:local-cli',
    );
    await runtime.sync.drain();
    const result = (await runtime.repository.runs(id))[0];
    console.log(JSON.stringify(result));
    if (result?.status !== 'SUCCEEDED') process.exitCode = 1;
  } catch {
    console.error('catalog_sync_failed_check_local_configuration');
    process.exitCode = 2;
  } finally {
    await runtime?.close();
  }
}
