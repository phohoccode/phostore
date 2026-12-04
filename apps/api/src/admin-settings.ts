import type { Pool } from '@sumistore/database';
import type { AppEnv } from '@sumistore/config';
import {
  SUPPLIER_SYNC_INTERVAL_SECONDS,
  type AdminSettingsDto,
  type AdminSettingsPatch,
  type CatalogSchedulerDto,
  type CatalogSupplierId,
  type SupplierSyncStatusDto,
} from '@sumistore/contracts';

const VALID_SYNC_INTERVALS = new Set<number>(SUPPLIER_SYNC_INTERVAL_SECONDS);
const MANAGED_SUPPLIERS: readonly CatalogSupplierId[] = [
  'sumistore',
  'canboso',
  'vuavia',
  'nghienai',
  'lehai',
];
const PARTNER_SUPPLIERS = ['canboso', 'vuavia', 'nghienai', 'lehai'] as const;

function validSyncInterval(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && VALID_SYNC_INTERVALS.has(value)
    ? value
    : undefined;
}

export function createAdminSettingsStore(pool: Pool | undefined, env: AppEnv) {
  async function read(): Promise<AdminSettingsDto> {
    if (!pool) return { available: false, values: null, updatedAt: null };
    const [settingsRes, readStateRes] = await Promise.all([
      pool.query(
        `SELECT key,value,updated_at FROM settings
         WHERE key IN ('sales_maintenance','catalog_sync_interval_seconds','catalog_sync_scheduler','supplier_sync_intervals','payment_runtime_enabled','purchase_runtime_enabled','bot_polling_enabled')`,
      ),
      pool.query(
        `SELECT supplier_id,fetched_at,last_attempt_at,error_code
         FROM supplier_read_state
         WHERE endpoint='products' AND supplier_id IN ('canboso','vuavia','nghienai','lehai')`,
      ),
    ]);
    const rows = settingsRes.rows;
    const maintenance = rows.find((row) => row.key === 'sales_maintenance');
    const interval = rows.find((row) => row.key === 'catalog_sync_interval_seconds');
    const supplierIntervalsRow = rows.find((row) => row.key === 'supplier_sync_intervals');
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
      | CatalogSchedulerDto
      | undefined;
    const heartbeatAge = stored?.lastHeartbeatAt
      ? Date.now() - Date.parse(stored.lastHeartbeatAt)
      : Infinity;
    const workerAlive = Number.isFinite(heartbeatAge) && heartbeatAge <= 45000;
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
    } else if (!workerAlive) {
      scheduler.status = 'UNAVAILABLE';
      scheduler.lastError = 'WORKER_HEARTBEAT_STALE';
      scheduler.nextRunAt = null;
    }

    const rawIntervals =
      supplierIntervalsRow?.value &&
      typeof supplierIntervalsRow.value === 'object' &&
      !Array.isArray(supplierIntervalsRow.value)
        ? (supplierIntervalsRow.value as Record<string, unknown>)
        : {};
    const supplierSyncIntervals: Partial<Record<CatalogSupplierId, number>> = {
      sumistore: seconds,
      canboso: validSyncInterval(rawIntervals.canboso) ?? 60,
      vuavia: validSyncInterval(rawIntervals.vuavia) ?? 60,
      nghienai: validSyncInterval(rawIntervals.nghienai) ?? 60,
      lehai: validSyncInterval(rawIntervals.lehai) ?? 60,
    };

    const readMap = new Map(
      readStateRes.rows.map((row) => [
        String(row.supplier_id),
        row as {
          supplier_id: string;
          fetched_at: Date | string | null;
          last_attempt_at: Date | string | null;
          error_code: string | null;
        },
      ]),
    );
    const supplierSchedulers: Partial<Record<CatalogSupplierId, SupplierSyncStatusDto>> = {
      sumistore: {
        status: scheduler.status,
        lastAttemptAt: null,
        lastSuccessAt: scheduler.lastSuccessAt ?? null,
        nextRunAt: scheduler.nextRunAt ?? null,
        lastError: scheduler.lastError ?? null,
        lastRunStatus: scheduler.lastRunStatus ?? null,
        intervalSeconds: seconds,
      },
    };
    for (const supplierId of PARTNER_SUPPLIERS) {
      const intervalSeconds = supplierSyncIntervals[supplierId] ?? 60;
      const state = readMap.get(supplierId);
      const lastAttemptAt = state?.last_attempt_at
        ? new Date(state.last_attempt_at).toISOString()
        : null;
      const lastSuccessAt = state?.fetched_at ? new Date(state.fetched_at).toISOString() : null;
      const lastError = state?.error_code ? String(state.error_code) : null;
      const lastRunStatus = lastError ? 'FAILED' : lastSuccessAt ? 'SUCCEEDED' : null;
      const status: CatalogSchedulerDto['status'] =
        intervalSeconds === 0
          ? 'DISABLED'
          : !workerAlive
            ? 'UNAVAILABLE'
            : lastError
              ? 'ERROR'
              : 'IDLE';
      const nextRunAt =
        intervalSeconds > 0 && workerAlive && lastAttemptAt
          ? new Date(
              Math.max(Date.now(), Date.parse(lastAttemptAt) + intervalSeconds * 1000),
            ).toISOString()
          : null;
      supplierSchedulers[supplierId] = {
        status,
        lastAttemptAt,
        lastSuccessAt,
        nextRunAt,
        lastError,
        lastRunStatus,
        intervalSeconds,
      };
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
        supplierSyncIntervals,
        supplierSchedulers,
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
    const sumistoreInterval =
      patch.catalogSyncIntervalSeconds ?? patch.supplierSyncIntervals?.sumistore;
    if (sumistoreInterval !== undefined && validSyncInterval(sumistoreInterval) === undefined)
      throw new Error('INVALID_SETTINGS_PATCH');
    if (patch.supplierSyncIntervals) {
      for (const [key, value] of Object.entries(patch.supplierSyncIntervals)) {
        if (
          !MANAGED_SUPPLIERS.includes(key as CatalogSupplierId) ||
          (value !== undefined && validSyncInterval(value) === undefined)
        )
          throw new Error('INVALID_SETTINGS_PATCH');
      }
    }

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
      if (sumistoreInterval !== undefined)
        await client.query(
          "INSERT INTO settings(key,value,updated_by) VALUES('catalog_sync_interval_seconds',jsonb_build_object('seconds',$1::integer),$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
          [sumistoreInterval, actor.id],
        );
      if (patch.supplierSyncIntervals || sumistoreInterval !== undefined) {
        const existing = (
          await client.query(
            "SELECT value FROM settings WHERE key='supplier_sync_intervals' FOR UPDATE",
          )
        ).rows[0]?.value as Record<string, unknown> | undefined;
        const merged: Record<string, number> = {};
        if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
          for (const id of MANAGED_SUPPLIERS) {
            const current = validSyncInterval(existing[id]);
            if (current !== undefined) merged[id] = current;
          }
        }
        if (patch.supplierSyncIntervals) {
          for (const id of MANAGED_SUPPLIERS) {
            const nextVal = patch.supplierSyncIntervals[id];
            if (nextVal !== undefined) merged[id] = nextVal;
          }
        }
        if (sumistoreInterval !== undefined) merged.sumistore = sumistoreInterval;
        await client.query(
          "INSERT INTO settings(key,value,updated_by) VALUES('supplier_sync_intervals',$1::jsonb,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
          [JSON.stringify(merged), actor.id],
        );
      }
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
            ...(sumistoreInterval === undefined
              ? {}
              : { catalogSyncIntervalSeconds: sumistoreInterval }),
            ...(patch.supplierSyncIntervals === undefined
              ? {}
              : { supplierSyncIntervals: patch.supplierSyncIntervals }),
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
