import {
  FulfillmentEngine,
  RecoveryNotificationConsumer,
  TelegramPrivateTransport,
} from '@sumistore/fulfillment';
import {
  SupplierRegistry,
  SumistoreSupplierAdapter,
  createCanbosoSupplierAdapter,
  createVuaviaSupplierAdapter,
  createNghienaiSupplierAdapter,
  createLehaiSupplierAdapter,
  type SumistoreClient,
} from '@sumistore/sumistore';
import type { AppEnv } from '@sumistore/config';
import type { Pool, ClaimedJob } from '@sumistore/database';
import { loadFulfillmentKeyring, fulfillmentKey, decryptUtf8 } from '@sumistore/security';
import { CanbosoDatabaseQuota } from '@sumistore/catalog';

/** Construction checks capabilities only. Never calls an external API at startup. */
export async function createFulfillmentRuntime(pool: Pool, env: AppEnv, client?: SumistoreClient) {
  if (env.PURCHASE_RUNTIME_MODE === 'test') throw new Error('FULFILLMENT_TEST_HARNESS_REQUIRED');
  if (env.PURCHASE_RUNTIME_MODE !== 'live') return undefined;
  if (
    !client ||
    !env.SUMISTORE_PARTNER_API_KEY ||
    /^(replace_me|placeholder|<)/i.test(env.SUMISTORE_PARTNER_API_KEY) ||
    !env.TELEGRAM_BOT_TOKEN ||
    (!env.FULFILLMENT_ENCRYPTION_KEY_BASE64 && !env.FULFILLMENT_KEYRING_FILE)
  )
    throw new Error('FULFILLMENT_LIVE_CONFIG_INVALID');
  const schema = (
    await pool.query(
      "SELECT to_regclass('fulfillment_delivery_parts') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('purchase_events') AND attname='delivery_attempt_id' AND NOT attisdropped) AND EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('fulfillment_runtime_control') AND attname='worker_ready_until' AND NOT attisdropped) AND EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('orders') AND attname='delivery_format' AND NOT attisdropped) AND EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('orders') AND attname='supplier_id' AND NOT attisdropped) AND EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('supplier_purchases') AND attname='supplier_id' AND NOT attisdropped) AND to_regclass('supplier_offers') IS NOT NULL AS ready",
    )
  ).rows[0];
  if (!schema?.ready) throw new Error('FULFILLMENT_SCHEMA_OUTDATED');
  const notificationSchema = await pool.query(
    "SELECT count(*)::int n FROM pg_attribute WHERE attrelid=to_regclass('recovery_notifications') AND attname IN ('telegram_message_id','recipient_telegram_snapshot','dispatch_started_at') AND NOT attisdropped",
  );
  if (notificationSchema.rows[0]?.n !== 3) throw new Error('FULFILLMENT_SCHEMA_OUTDATED');
  const { currentKeyVersion: keyVersion, keyring } = loadFulfillmentKeyring(env);
  const versions = await pool.query(
    `SELECT key_version FROM (
          SELECT f.key_version FROM fulfillments f JOIN orders o ON o.id=f.order_id WHERE o.payment_mode='LIVE'
          UNION ALL
          SELECT a.evidence_key_version FROM purchase_attempts a JOIN supplier_purchases s ON s.id=a.supplier_purchase_id WHERE s.mode='LIVE'
        ) encrypted WHERE key_version IS NOT NULL GROUP BY key_version`,
  );
  for (const row of versions.rows) fulfillmentKey(keyring, String(row.key_version));
  const samples = await pool.query(`SELECT DISTINCT ON (key_version,source) * FROM (
    SELECT f.key_version,f.ciphertext,f.nonce,f.auth_tag,f.order_id,f.owner_telegram_snapshot AS owner,'fulfillment' AS source
      FROM fulfillments f JOIN orders o ON o.id=f.order_id WHERE o.payment_mode='LIVE'
    UNION ALL
    SELECT a.evidence_key_version,a.evidence_ciphertext,a.evidence_nonce,a.evidence_auth_tag,s.order_id,s.customer_owner_snapshot,'evidence'
      FROM purchase_attempts a JOIN supplier_purchases s ON s.id=a.supplier_purchase_id WHERE s.mode='LIVE' AND a.evidence_ciphertext IS NOT NULL
    ) encrypted ORDER BY key_version,source`);
  try {
    for (const row of samples.rows)
      decryptUtf8(
        {
          keyVersion: row.key_version,
          ciphertext: row.ciphertext.toString('base64'),
          nonce: row.nonce.toString('base64'),
          authTag: row.auth_tag.toString('base64'),
        },
        fulfillmentKey(keyring, row.key_version),
        `${row.order_id}:${row.owner}`,
      );
  } catch {
    throw new Error('FULFILLMENT_KEY_VALIDATION_FAILED');
  }
  const supplierRegistry = new SupplierRegistry();
  const supplier = new SumistoreSupplierAdapter(client);
  supplierRegistry.register(supplier);
  // CanBoSo is opt-in and remains disabled unless a separate go-live flag and
  // a rotated server-side buyer key are supplied. No request is made here.
  const canboso = createCanbosoSupplierAdapter({
    buyerKey: env.CANBOSO_BUYER_API_KEY,
    readOnlyEnabled: env.CANBOSO_READ_ONLY_ENABLED,
    purchaseEnabled: env.CANBOSO_PURCHASE_ENABLED,
    quotaStore: new CanbosoDatabaseQuota(pool),
  });
  supplierRegistry.register(canboso);
  supplierRegistry.register(
    createVuaviaSupplierAdapter({
      apiKey: env.VUAVIA_API_KEY,
      purchaseEnabled: true,
      authorizePurchase: async () =>
        (
          await pool.query(`SELECT 1 FROM vuavia_purchase_control pc
      JOIN suppliers s ON s.id='vuavia' WHERE pc.singleton AND pc.enabled AND pc.currency_verified
        AND s.status='ENABLED'`)
        ).rowCount === 1,
    }),
  );
  supplierRegistry.register(
    createNghienaiSupplierAdapter({
      apiKey: env.NGHIENAI_API_KEY,
      purchaseEnabled: env.NGHIENAI_PURCHASE_ENABLED === true,
      authorizePurchase: async () =>
        (
          await pool.query(`SELECT 1 FROM nghienai_purchase_control pc
      JOIN suppliers s ON s.id='nghienai' WHERE pc.singleton AND pc.enabled AND s.status='ENABLED'`)
        ).rowCount === 1,
    }),
  );
  supplierRegistry.register(
    createLehaiSupplierAdapter({
      apiKey: env.LEHAI_API_KEY,
      purchaseEnabled: env.LEHAI_PURCHASE_ENABLED === true,
      authorizePurchase: async () =>
        (
          await pool.query(`SELECT 1 FROM lehai_purchase_control pc
      JOIN suppliers s ON s.id='lehai' WHERE pc.singleton AND pc.enabled AND s.status='ENABLED'`)
        ).rowCount === 1,
    }),
  );
  const telegram = new TelegramPrivateTransport(env.TELEGRAM_BOT_TOKEN);
  const engine = new FulfillmentEngine(pool, supplierRegistry, telegram, {
    enabled: true,
    mode: 'LIVE',
    fixtureTag: 'P08_LIVE',
    testOwnerIds: [],
    currentKeyVersion: keyVersion,
    keyring,
    customer: {
      callbackSecret: '',
      maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
      minMarginBps: env.MIN_GROSS_MARGIN_BPS,
    },
    leaseSeconds: env.WORKER_LEASE_SECONDS,
  });
  const recoveryNotifications = new RecoveryNotificationConsumer(pool, telegram, {
    leaseSeconds: Math.max(90, env.WORKER_LEASE_SECONDS),
    cleanupIntervalSeconds: env.WORKER_NOTIFICATION_CLEANUP_INTERVAL_SECONDS,
  });
  return {
    engine,
    supplierRegistry,
    recoveryNotifications,
    async beforeTick() {
      await engine.recover();
      if (env.VUAVIA_API_KEY || env.NGHIENAI_API_KEY || env.LEHAI_API_KEY)
        await engine.pollPendingSupplierOrders();
      try {
        await recoveryNotifications.tick();
      } catch {
        console.error(
          JSON.stringify({
            service: 'worker',
            event: 'recovery_notification_error',
            code: 'RECOVERY_TICK_FAILED',
          }),
        );
      }
    },
    async heartbeat() {
      await pool.query(
        'UPDATE fulfillment_runtime_control SET worker_ready_until=now()+make_interval(secs=>$1) WHERE singleton',
        [env.WORKER_LEASE_SECONDS * 2],
      );
    },
    handlers: {
      PURCHASE: async (job: ClaimedJob) => {
        const claim = await engine.claimPurchase(job);
        if (!claim) return;
        await engine.processPurchase(claim);
      },
      DELIVERY: async (job: ClaimedJob) => {
        const claim = await engine.claimDelivery(job);
        if (!claim) return;
        await engine.processDelivery(claim);
      },
    },
  };
}
