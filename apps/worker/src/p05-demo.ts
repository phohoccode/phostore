import { isolatedTestDatabase } from '@sumistore/database';
import {
  TestFulfillmentEngine,
  InterceptedTelegramTransport,
  FulfillmentReadRepository,
} from '@sumistore/fulfillment';
import { syntheticOptions, syntheticPaidFixture } from '@sumistore/fulfillment/testing';
import { FakePartnerPurchaseProvider } from '@sumistore/sumistore';
import { createP05TestWorker } from './p05.js';
if (!process.argv.includes('--synthetic') || process.env.NODE_ENV === 'production')
  throw new Error('P05_DEMO_REQUIRES_EXPLICIT_SYNTHETIC_NON_PRODUCTION');
// No dotenv, Telegram token, supplier key or production DATABASE_URL is loaded.
const originalFetch = globalThis.fetch;
let blockedHttpAttempts = 0;
globalThis.fetch = async () => {
  blockedHttpAttempts++;
  throw new Error('P05_DEMO_PROVIDER_HTTP_FORBIDDEN');
};
const db = await isolatedTestDatabase();
try {
  const options = syntheticOptions(),
    provider = new FakePartnerPurchaseProvider(),
    transport = new InterceptedTelegramTransport();
  const order = await syntheticPaidFixture(db.pool, options);
  const engine = new TestFulfillmentEngine(db.pool, provider, transport, options);
  const worker = createP05TestWorker(engine);
  await worker.tick();
  const storage = (
    await db.pool.query(
      'SELECT octet_length(ciphertext)>0 encrypted,octet_length(nonce) nonce_bytes,octet_length(auth_tag) tag_bytes FROM fulfillments WHERE order_id=$1',
      [order.orderId],
    )
  ).rows[0];
  const detail = await new FulfillmentReadRepository(db.pool).detail(order.orderId);
  if (
    detail.purchaseStatus !== 'DELIVERED' ||
    transport.sent.length !== 1 ||
    !storage?.encrypted ||
    provider.calls !== 1 ||
    blockedHttpAttempts !== 0
  )
    throw new Error('P05_DEMO_ASSERTION_FAILED');
  console.log(
    JSON.stringify({
      demo: 'P05_SYNTHETIC_ONLY',
      supplierCalls: provider.calls,
      blockedProviderHttpAttempts: blockedHttpAttempts,
      interceptedDeliveryCount: transport.sent.length,
      storage,
      detail,
    }),
  );
} finally {
  await db.close();
  globalThis.fetch = originalFetch;
}
