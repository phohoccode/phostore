import type { Pool } from 'pg';

export type RuntimeSettingDefaults = {
  paymentEnabled: boolean;
  purchaseEnabled: boolean;
  botPollingEnabled: boolean;
};

/**
 * Reads an optional admin override. Missing or malformed rows deliberately
 * fall back to the environment default supplied by the caller.
 */
export async function readBooleanRuntimeSetting(
  pool: Pick<Pool, 'query'>,
  key: string,
  fallback: boolean,
): Promise<boolean> {
  const row = (await pool.query('SELECT value FROM settings WHERE key=$1 LIMIT 1', [key])).rows[0];
  const value = row?.value;
  if (!value || typeof value !== 'object' || !('enabled' in value)) return fallback;
  const enabled = (value as { enabled?: unknown }).enabled;
  return typeof enabled === 'boolean' ? enabled : fallback;
}

/**
 * Resolve all process-level switches once during service startup. A missing or
 * malformed row deliberately falls back to the deployment environment value.
 */
export async function readRuntimeSettings(
  pool: Pick<Pool, 'query'>,
  defaults: RuntimeSettingDefaults,
): Promise<RuntimeSettingDefaults> {
  const [paymentEnabled, purchaseEnabled, botPollingEnabled] = await Promise.all([
    readBooleanRuntimeSetting(pool, 'payment_runtime_enabled', defaults.paymentEnabled),
    readBooleanRuntimeSetting(pool, 'purchase_runtime_enabled', defaults.purchaseEnabled),
    readBooleanRuntimeSetting(pool, 'bot_polling_enabled', defaults.botPollingEnabled),
  ]);
  return { paymentEnabled, purchaseEnabled, botPollingEnabled };
}
