import type { Pool } from 'pg';
import type { AppEnv } from '@sumistore/config';
import type {
  AdminSettingsDto,
  AdminSettingsPatch,
  CatalogSchedulerDto,
} from '@sumistore/contracts';

/** Exact V1 Admin settings store, pointed at the legacy runtime pool. */
export function createLegacySettingsStore(pool: Pool, env: AppEnv) {
  async function read(): Promise<AdminSettingsDto> {
    const rows = (
      await pool.query(
        "SELECT key,value,updated_at FROM settings WHERE key IN ('sales_maintenance','catalog_sync_interval_seconds','catalog_sync_scheduler','payment_runtime_enabled','purchase_runtime_enabled','bot_polling_enabled')",
      )
    ).rows;
    const value = (key: string) =>
      rows.find((row) => row.key === key)?.value as
        { enabled?: boolean; seconds?: number } | undefined;
    const payment =
      value('payment_runtime_enabled')?.enabled ?? env.PAYMENT_RUNTIME_MODE !== 'disabled';
    const purchase =
      value('purchase_runtime_enabled')?.enabled ?? env.PURCHASE_RUNTIME_MODE !== 'disabled';
    const interval =
      value('catalog_sync_interval_seconds')?.seconds ?? env.CATALOG_SYNC_INTERVAL_SECONDS;
    const stored = rows.find((row) => row.key === 'catalog_sync_scheduler')?.value as
      CatalogSchedulerDto | undefined;
    const scheduler: CatalogSchedulerDto = {
      status: 'UNKNOWN',
      lastHeartbeatAt: null,
      nextRunAt: null,
      lastError: null,
      ...stored,
    };
    const age = stored?.lastHeartbeatAt
      ? Date.now() - Date.parse(stored.lastHeartbeatAt)
      : Infinity;
    if (interval === 0)
      Object.assign(scheduler, { status: 'DISABLED', nextRunAt: null, lastError: null });
    else if (!Number.isFinite(age) || age > 45_000)
      Object.assign(scheduler, {
        status: 'UNAVAILABLE',
        nextRunAt: null,
        lastError: 'WORKER_HEARTBEAT_STALE',
      });
    return {
      available: true,
      values: {
        integrationMode: env.INTEGRATION_MODE,
        salesMaintenance: value('sales_maintenance')?.enabled ?? env.SALES_MAINTENANCE,
        paymentRuntimeMode: payment ? env.PAYMENT_RUNTIME_MODE : 'disabled',
        purchaseRuntimeMode: purchase ? env.PURCHASE_RUNTIME_MODE : 'disabled',
        botPollingEnabled: value('bot_polling_enabled')?.enabled ?? env.BOT_POLLING_ENABLED,
        catalogSyncIntervalSeconds: interval,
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
  async function update(patch: AdminSettingsPatch, subject: string) {
    if (
      patch.catalogSyncIntervalSeconds !== undefined &&
      ![0, 300, 600, 900, 1800, 3600].includes(patch.catalogSyncIntervalSeconds)
    )
      throw new Error('INVALID_SETTINGS_PATCH');
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const actor = (
        await c.query(
          "SELECT id FROM admin_users WHERE auth_subject=$1 AND active=true AND role='OWNER' FOR SHARE",
          [subject],
        )
      ).rows[0];
      if (!actor) throw new Error('ADMIN_OWNER_REQUIRED');
      await c.query(
        "INSERT INTO settings(key,value,updated_by) VALUES('sales_maintenance',jsonb_build_object('enabled',$1::boolean),$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
        [patch.salesMaintenance, actor.id],
      );
      if (patch.catalogSyncIntervalSeconds !== undefined)
        await c.query(
          "INSERT INTO settings(key,value,updated_by) VALUES('catalog_sync_interval_seconds',jsonb_build_object('seconds',$1::integer),$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
          [patch.catalogSyncIntervalSeconds, actor.id],
        );
      for (const [key, enabled] of [
        ['payment_runtime_enabled', patch.paymentEnabled],
        ['purchase_runtime_enabled', patch.purchaseEnabled],
        ['bot_polling_enabled', patch.botPollingEnabled],
      ] as const)
        if (enabled !== undefined)
          await c.query(
            "INSERT INTO settings(key,value,updated_by) VALUES($1,jsonb_build_object('enabled',$2::boolean),$3) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
            [key, enabled, actor.id],
          );
      await c.query(
        "INSERT INTO audit_logs(admin_user_id,actor_subject,action,aggregate_type,metadata) VALUES($1,$2,'ADMIN_SETTINGS_UPDATED','settings',$3::jsonb)",
        [actor.id, subject, JSON.stringify({ keys: Object.keys(patch) })],
      );
      await c.query('COMMIT');
      return read();
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    } finally {
      c.release();
    }
  }
  return { read, update };
}
