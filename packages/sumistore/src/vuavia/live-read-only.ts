import { loadEnvFile, parseEnv, requireReadOnlyConsent } from '@sumistore/config';
import { VuaviaClient } from './vuavia.client.js';

if (!process.argv.includes('--confirm-read-only'))
  throw new Error('VUAVIA_EXPLICIT_READ_ONLY_CONFIRMATION_REQUIRED');
loadEnvFile();
const env = parseEnv();
requireReadOnlyConsent(env);
const client = new VuaviaClient({ apiKey: env.VUAVIA_API_KEY });
// Intentionally prints no balance, order IDs, keys, names or delivery data.
for (const [endpoint, call] of [
  ['balance', () => client.getWalletBalance()],
  ['products', () => client.listProducts({ size: 1 })],
  ['orders', () => client.listOrders({ size: 1 })],
] as const) {
  try {
    const data = await call();
    console.info(
      JSON.stringify({ supplierId: 'vuavia', endpoint, result: 'PASS', schemaValidated: true }),
    );
    if (
      endpoint === 'orders' &&
      'content' in data &&
      data.content[0] &&
      'status' in data.content[0]
    ) {
      await client.getOrder(data.content[0].id);
      console.info(
        JSON.stringify({
          supplierId: 'vuavia',
          endpoint: 'order-detail',
          result: 'PASS',
          schemaValidated: true,
        }),
      );
    } else if (endpoint === 'orders')
      console.info(
        JSON.stringify({
          supplierId: 'vuavia',
          endpoint: 'order-detail',
          result: 'SKIP',
          code: 'NO_ORDERS',
        }),
      );
  } catch (error) {
    console.error(
      JSON.stringify({
        supplierId: 'vuavia',
        endpoint,
        result: 'FAIL',
        code:
          error instanceof Error && /^VUAVIA_[A-Z_]+$/.test(error.message)
            ? error.message
            : 'VUAVIA_READ_FAILED',
      }),
    );
    process.exitCode = 1;
  }
}
