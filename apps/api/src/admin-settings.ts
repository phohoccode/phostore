import type { Pool } from '@sumistore/database';
import type { AppEnv } from '@sumistore/config';
import type {
  AdminSettingsDto,
  AdminSettingsPatch,
  CatalogSchedulerDto,
} from '@sumistore/contracts';

export function createAdminSettingsStore(pool: Pool | undefined, env: AppEnv) {
  async function read(): Promise<AdminSettingsDto> {
    if (!pool) return { available: false, values: null, updatedAt: null };
    const rows = (
      await pool.query(
        "SELECT key,value,updated_at FROM settings WHERE key IN ('sales_maintenance','catalog_sync_interval_seconds','catalog_sync_scheduler','payment_runtime_enabled','purchase_runtime_enabled','bot_polling_enabled')",
      )
    ).rows;
    const maintenance = rows.find((row) => row.key === 'sales_maintenance');
    const interval = rows.find((row) => row.key === 'catalog_sync_interval_seconds');
    const paymentOverride = rows.find((row) => row.key === 'payment_runtime_enabled');
    const purchaseOverride = rows.find((row) => row.key === 'purchase_runtime_enabled');
    const pollingOverride = rows.find((row) => row.key === 'bot_polling_enabled');
    const override = (row: typeof paymentOverride) =>
      row?.value &&
      typeof row.value === 'object' &&
      'enabled' in row.value &&
      typeof row.value.enabled === 'boolean'
        ? row.value.enabled
        : undefined;
    const paymentEnabled = override(paymentOverride) ?? env.PAYMENT_RUNTIME_MODE !== 'disabled';
    const purchaseEnabled = override(purchaseOverride) ?? env.PURCHASE_RUNTIME_MODE !== 'disabled';
    const botPollingEnabled = override(pollingOverride) ?? env.BOT_POLLING_ENABLED;
    const seconds =
      interval &&
      interval.value &&
      typeof interval.value === 'object' &&
      'seconds' in interval.value
        ? Number(interval.value.seconds)
        : env.CATALOG_SYNC_INTERVAL_SECONDS;
    const stored = rows.find((row) => row.key === 'catalog_sync_scheduler')?.value as
      CatalogSchedulerDto | undefined;
    const heartbeatAge = stored?.lastHeartbeatAt
      ? Date.now() - Date.parse(stored.lastHeartbeatAt)
      : Infinity;
    const scheduler: CatalogSchedulerDto = {
      status: 'UNKNOWN',
      lastHeartbeatAt: null,
      nextRunAt: null,
      lastError: null,
      ...stored,
    };
    if (seconds === 0) {
      scheduler.status = 'DISABLED';
      scheduler.nextRunAt = null;
      scheduler.lastError = null;
    } else if (!Number.isFinite(heartbeatAge) || heartbeatAge > 45000) {
      scheduler.status = 'UNAVAILABLE';
      scheduler.lastError = 'WORKER_HEARTBEAT_STALE';
      scheduler.nextRunAt = null;
    }
    return {
      available: true,
      values: {
        integrationMode: env.INTEGRATION_MODE,
        salesMaintenance: maintenance ? Boolean(maintenance.value.enabled) : env.SALES_MAINTENANCE,
        paymentRuntimeMode: paymentEnabled ? env.PAYMENT_RUNTIME_MODE : 'disabled',
        purchaseRuntimeMode: purchaseEnabled ? env.PURCHASE_RUNTIME_MODE : 'disabled',
        botPollingEnabled,
        catalogSyncIntervalSeconds: seconds,
        supplierDataMaxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
        catalogScheduler: scheduler,
      },
      updatedAt: rows.length
        ? new Date(
            Math.max(
              ...rows.map((row) => new Date(row.updated_at).getTime()).filter(Number.isFinite),
            ),
          ).toISOString()
        : null,
    };
  }
  async function update(patch: AdminSettingsPatch, subject: string): Promise<AdminSettingsDto> {
    if (!pool) throw new Error('SETTINGS_WRITE_UNAVAILABLE');
    if (
      patch.catalogSyncIntervalSeconds !== undefined &&
      ![0, 300, 600, 900, 1800, 3600].includes(patch.catalogSyncIntervalSeconds)
    )
      throw new Error('INVALID_SETTINGS_PATCH');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const actor = (
        await client.query(
          "SELECT id FROM admin_users WHERE auth_subject=$1 AND active=true AND role='OWNER' FOR SHARE",
          [subject],
        )
      ).rows[0];
      if (!actor) throw new Error('ADMIN_OWNER_REQUIRED');
      await client.query(
        "INSERT INTO settings(key,value,updated_by) VALUES('sales_maintenance',jsonb_build_object('enabled',$1::boolean),$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
        [patch.salesMaintenance, actor.id],
      );
      if (patch.catalogSyncIntervalSeconds !== undefined)
        await client.query(
          "INSERT INTO settings(key,value,updated_by) VALUES('catalog_sync_interval_seconds',jsonb_build_object('seconds',$1::integer),$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
          [patch.catalogSyncIntervalSeconds, actor.id],
        );
      for (const [key, value] of [
        ['payment_runtime_enabled', patch.paymentEnabled],
        ['purchase_runtime_enabled', patch.purchaseEnabled],
        ['bot_polling_enabled', patch.botPollingEnabled],
      ] as const) {
        if (value !== undefined)
          await client.query(
            "INSERT INTO settings(key,value,updated_by) VALUES($1,jsonb_build_object('enabled',$2::boolean),$3) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
            [key, value, actor.id],
          );
      }
      await client.query(
        "INSERT INTO audit_logs(admin_user_id,actor_subject,action,aggregate_type,metadata) VALUES($1,$2,'ADMIN_SETTINGS_UPDATED','settings',$3::jsonb)",
        [
          actor.id,
          subject,
          JSON.stringify({
            keys: Object.keys(patch),
            ...(patch.catalogSyncIntervalSeconds === undefined
              ? {}
              : { catalogSyncIntervalSeconds: patch.catalogSyncIntervalSeconds }),
            ...(patch.paymentEnabled === undefined ? {} : { paymentEnabled: patch.paymentEnabled }),
            ...(patch.purchaseEnabled === undefined
              ? {}
              : { purchaseEnabled: patch.purchaseEnabled }),
            ...(patch.botPollingEnabled === undefined
              ? {}
              : { botPollingEnabled: patch.botPollingEnabled }),
          }),
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return read();
  }
  return { read, update };
}
