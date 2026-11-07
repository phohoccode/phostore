import {
  FulfillmentEngine,
  RecoveryNotificationConsumer,
  TelegramPrivateTransport,
} from '@sumistore/fulfillment';
import { LivePartnerPurchaseProvider, type SumistoreClient } from '@sumistore/sumistore';
import type { AppEnv } from '@sumistore/config';
import type { Pool, ClaimedJob } from '@sumistore/database';

/** Construction checks capabilities only. Never calls an external API at startup. */
export async function createFulfillmentRuntime(pool: Pool, env: AppEnv, client?: SumistoreClient) {
  if (env.PURCHASE_RUNTIME_MODE !== 'live') return undefined;
  if (
    !client ||
    !env.SUMISTORE_PARTNER_API_KEY ||
    /^(replace_me|placeholder|<)/i.test(env.SUMISTORE_PARTNER_API_KEY) ||
    !env.TELEGRAM_BOT_TOKEN ||
    !env.FULFILLMENT_ENCRYPTION_KEY_BASE64
  )
    throw new Error('FULFILLMENT_LIVE_CONFIG_INVALID');
  const schema = (
    await pool.query(
      "SELECT to_regclass('fulfillment_delivery_parts') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('fulfillment_runtime_control') AND attname='worker_ready_until' AND NOT attisdropped) AND EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('orders') AND attname='delivery_format' AND NOT attisdropped) AS ready",
    )
  ).rows[0];
  if (!schema?.ready) throw new Error('FULFILLMENT_SCHEMA_OUTDATED');
  const notificationSchema = await pool.query(
    "SELECT count(*)::int n FROM pg_attribute WHERE attrelid=to_regclass('recovery_notifications') AND attname IN ('telegram_message_id','recipient_telegram_snapshot','dispatch_started_at') AND NOT attisdropped",
  );
  if (notificationSchema.rows[0]?.n !== 3) throw new Error('FULFILLMENT_SCHEMA_OUTDATED');
  const keyVersion = env.FULFILLMENT_ENCRYPTION_KEY_VERSION;
  if (
    (
      await pool.query(
        `SELECT 1 FROM (
          SELECT f.key_version FROM fulfillments f JOIN orders o ON o.id=f.order_id WHERE o.payment_mode='LIVE'
          UNION ALL
          SELECT a.evidence_key_version FROM purchase_attempts a JOIN supplier_purchases s ON s.id=a.supplier_purchase_id WHERE s.mode='LIVE'
        ) encrypted WHERE key_version IS NOT NULL AND key_version<>$1 LIMIT 1`,
        [keyVersion],
      )
    ).rowCount
  )
    throw new Error('FULFILLMENT_PREVIOUS_KEY_REQUIRED');
  const telegram = new TelegramPrivateTransport(env.TELEGRAM_BOT_TOKEN);
  const engine = new FulfillmentEngine(
    pool,
    new LivePartnerPurchaseProvider({ apiKey: env.SUMISTORE_PARTNER_API_KEY, client }),
    telegram,
    {
      enabled: true,
      mode: 'LIVE',
      fixtureTag: 'P08_LIVE',
      testOwnerIds: [],
      currentKeyVersion: keyVersion,
      keyring: { [keyVersion]: env.FULFILLMENT_ENCRYPTION_KEY_BASE64 },
      customer: {
        callbackSecret: '',
        maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
        minMarginBps: env.MIN_GROSS_MARGIN_BPS,
      },
      leaseSeconds: env.WORKER_LEASE_SECONDS,
    },
  );
  const recoveryNotifications = new RecoveryNotificationConsumer(pool, telegram, {
    leaseSeconds: Math.max(90, env.WORKER_LEASE_SECONDS),
  });
  return {
    engine,
    recoveryNotifications,
    async beforeTick() {
      await pool.query(
        'UPDATE fulfillment_runtime_control SET worker_ready_until=now()+make_interval(secs=>$1) WHERE singleton',
        [env.WORKER_LEASE_SECONDS * 2],
      );
      await engine.recover();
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
